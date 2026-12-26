"""AeroRescue authenticated CPU inference and mission API."""

import asyncio
from contextlib import asynccontextmanager, closing
import csv
import json
import logging
import os
from pathlib import Path
from typing import Literal
from uuid import UUID

import cv2
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, Depends, HTTPException, Query, UploadFile, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, ConfigDict, Field
from PIL import Image
from starlette.concurrency import run_in_threadpool
from vision import Detector, clip, still

base = Path(__file__).parent
load_dotenv(base / ".env")
url = os.environ["SUPABASE_URL"].rstrip("/")
key = os.environ["SUPABASE_KEY"]
log = logging.getLogger("uvicorn.error")
bearer = HTTPBearer(auto_error=False)


@asynccontextmanager
async def lifespan(app):
    app.state.detector = Detector(base / os.getenv("MODEL_PATH", "best.onnx"))
    app.state.lock = asyncio.Lock()
    log.info("Thermal person detector ready on CPU")
    async with httpx.AsyncClient(
        base_url=url, headers={"apikey": key}, timeout=20
    ) as client:
        app.state.client = client
        yield


app = FastAPI(
    title="AeroRescue AI",
    version="1.0.0",
    lifespan=lifespan,
    description="Academic thermal imagery prototype. Human review required. Coordinates are operator supplied.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ["CORS_ORIGINS"].split(","),
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def limits(request: Request, call_next):
    if request.method in ("POST", "PATCH"):
        length = request.headers.get("content-length", "")
        if not length.isdigit() or len(length) > 10 or int(length) > 21 * 1024**2:
            return JSONResponse(
                {"detail": "Content-Length required. Maximum request 21 MiB."}, 413
            )
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.exception_handler(httpx.HTTPError)
async def unavailable(request, exc):
    log.warning("Supabase connection failed")
    return JSONResponse({"detail": "Account service temporarily unavailable"}, 503)


async def auth(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not credentials:
        raise HTTPException(401, "Sign in required")
    headers = {
        "Authorization": "Bearer " + credentials.credentials,
        "Prefer": "return=representation",
    }
    result = await app.state.client.get("/auth/v1/user", headers=headers)
    if result.status_code >= 500:
        raise HTTPException(503, "Identity service unavailable")
    if result.status_code != 200 or not result.json().get("id"):
        raise HTTPException(401, "Session expired. Sign in again.")
    return headers


@app.get("/health")
def health():
    return dict(status="ok", model=bool(app.state.detector), runtime="ONNX Runtime CPU")


@app.get("/model-info")
def model_info():
    with (base / "results.csv").open() as f:
        curves = [{k: float(v) for k, v in row.items()} for row in csv.DictReader(f)]
    return dict(
        model="YOLOv8n",
        classes=["person"],
        dataset="HIT-UAV",
        size=416,
        epochs=10,
        test=json.loads((base / "test_metrics.json").read_text()),
        training=curves,
    )


def infer(file, threshold, is_video):
    try:
        metadata = {}
        with closing(clip(file, metadata) if is_video else still(file)) as frames:
            result = app.state.detector.run(frames, threshold, video=is_video)
            result.update(metadata)
            return result
    except (ValueError, OSError, cv2.error, Image.DecompressionBombError, SyntaxError):
        raise HTTPException(
            422,
            "Invalid or oversized media. Use JPEG, PNG, WebP up to 8 MP or MP4 up to 120 frames and 1080p.",
        ) from None


async def process(file, threshold, video=False):
    if not file.size or file.size > (20 if video else 8) * 1024**2:
        raise HTTPException(413, "Empty file or file size exceeded")
    lock = app.state.lock
    if lock.locked():
        raise HTTPException(429, "Detector busy. Retry in a few seconds.")
    async with lock:
        data = await run_in_threadpool(infer, file.file, threshold, video)
    log.info(
        "Inference complete: %d frames, %d boxes, %.1f ms",
        data["frames"],
        len(data["boxes"]),
        data["elapsed_ms"],
    )
    return {
        **data,
        "count": len(data["boxes"]),
        "kind": "video" if video else "image",
        "filename": (file.filename or "upload")[:255],
    }


@app.post("/detect/image", dependencies=[Depends(auth)])
async def image(file: UploadFile, threshold: float = Query(0.25, ge=0.05, le=0.95)):
    """Up to 8 MiB. Boxes use original pixel coordinates [left, top, right, bottom]."""
    return await process(file, threshold)


async def stream_frames(file, threshold):
    metadata = {}
    count = 0
    lock = app.state.lock
    if lock.locked():
        yield json.dumps({"error": "Detector busy. Retry shortly."}) + "\n"
        return
    try:
        async with lock, asyncio.timeout(180):
            with closing(clip(file.file, metadata)) as frames:
                rows = app.state.detector.scan(frames, threshold, video=True)
                while True:
                    row = await run_in_threadpool(next, rows, None)
                    if row is None:
                        break
                    count += 1
                    yield json.dumps({**metadata, **row}, allow_nan=False) + "\n"
            if not count or (metadata.get("total_frames") or 0) > count:
                raise ValueError("Incomplete video")
            yield json.dumps({"done": True, "frames": count}) + "\n"
    except TimeoutError:
        yield json.dumps({"error": "Processing timed out. Try a shorter clip."}) + "\n"
    except (ValueError, OSError, cv2.error, OverflowError):
        yield (
            json.dumps(
                {
                    "error": "Could not decode the full MP4. Use up to 120 frames at 1080p."
                }
            )
            + "\n"
        )


@app.post("/detect/video", dependencies=[Depends(auth)])
async def video(
    file: UploadFile,
    threshold: float = Query(0.25, ge=0.05, le=0.95),
    stream: bool = False,
):
    """MP4 up to 20 MiB, 120 frames. stream=true emits one NDJSON record per frame and a final done or error record."""
    if stream:
        if not file.size or file.size > 20 * 1024**2:
            raise HTTPException(413, "Empty file or file size exceeded")
        return StreamingResponse(
            stream_frames(file, threshold),
            media_type="application/x-ndjson",
            headers={
                "X-Accel-Buffering": "no",
                "Cache-Control": "no-store, no-transform",
            },
        )
    return await process(file, threshold, True)


Mode = Literal[
    "Flood", "Earthquake", "Forest Fire", "Landslide", "Avalanche", "Missing Person"
]


class Changes(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, allow_inf_nan=False
    )
    name: str | None = Field(None, min_length=1, max_length=120)
    area: str | None = Field(None, min_length=1, max_length=180)
    mode: Mode | None = None
    priority: Literal["Normal", "High", "Critical"] | None = None
    status: Literal["Planned", "Active", "Paused", "Completed"] | None = None
    lat: float | None = Field(None, ge=-90, le=90)
    lng: float | None = Field(None, ge=-180, le=180)
    radius: int | None = Field(None, ge=10, le=50000)
    context: str | None = Field(None, max_length=500)
    notes: str | None = Field(None, max_length=2000)


class Mission(Changes):
    name: str = Field(min_length=1, max_length=120)
    area: str = Field(min_length=1, max_length=180)
    mode: Mode


async def db(headers, table, method="GET", id=None, data=None):
    params = (
        {"id": f"eq.{id}"}
        if id
        else {"order": "created_at.desc"}
        if method == "GET"
        else {}
    )
    result = await app.state.client.request(
        method,
        "/rest/v1/" + table,
        headers=headers,
        params=params,
        json=data.model_dump(exclude_unset=True) if data else None,
    )
    if result.is_error:
        raise HTTPException(
            result.status_code,
            "Database request rejected. Check field values and coordinate pair.",
        )
    rows = result.json()
    if id or method == "POST":
        if not rows:
            raise HTTPException(404, "Mission unavailable")
        return rows[0]
    return rows


@app.get("/missions")
async def missions(headers=Depends(auth)):
    return await db(headers, "missions")


@app.post("/missions", status_code=201)
async def create(mission: Mission, headers=Depends(auth)):
    return await db(headers, "missions", "POST", data=mission)


@app.get("/missions/{id}")
async def mission(id: UUID, headers=Depends(auth)):
    return await db(headers, "missions", id=id)


@app.patch("/missions/{id}")
async def edit(id: UUID, changes: Changes, headers=Depends(auth)):
    if not changes.model_fields_set:
        raise HTTPException(422, "Specify changes")
    return await db(headers, "missions", "PATCH", id, changes)


@app.get("/detections")
async def detections(headers=Depends(auth)):
    return await db(headers, "detections")


@app.get("/reports")
async def reports(headers=Depends(auth)):
    return await db(headers, "reports")


@app.get("/analytics")
async def analytics(headers=Depends(auth)):
    missions, records = await asyncio.gather(
        db(headers, "missions"), db(headers, "detections")
    )
    return dict(
        missions=len(missions),
        active=sum(m["status"] == "Active" for m in missions),
        boxes=sum(d["count"] for d in records),
        pending=sum(d["review"] == "Pending" for d in records),
        frames=sum(d["frames"] for d in records),
    )
