"""Single-class YOLOv8, fixed 416 square input and CPU NMS."""

import base64
import hashlib
import os
from pathlib import Path
import tempfile
import time
import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

cv2.setNumThreads(1)
MAX_PIXELS = 8000000
MAX_FRAMES = 120
Image.MAX_IMAGE_PIXELS = MAX_PIXELS


class Detector:
    def __init__(self, path):
        if (
            hashlib.sha256(Path(path).read_bytes()).hexdigest()
            != os.environ["MODEL_SHA256"]
        ):
            raise RuntimeError("Model integrity check failed")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        self.net = ort.InferenceSession(
            str(path), options, providers=["CPUExecutionProvider"]
        )
        assert self.net.get_outputs()[0].shape == [1, 5, 3549]

    def predict(self, frame, threshold):
        h, w = frame.shape[:2]
        scale = 416 / max(w, h)
        nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
        x, y = (416 - nw) // 2, (416 - nh) // 2
        canvas = np.full((416, 416, 3), 114, np.uint8)
        canvas[y : y + nh, x : x + nw] = cv2.resize(frame, (nw, nh))
        tensor = (
            np.ascontiguousarray(
                canvas[:, :, ::-1].transpose(2, 0, 1)[None], np.float32
            )
            / 255
        )
        raw = self.net.run(None, {"images": tensor})[0][0].T
        raw = raw[raw[:, 4] > threshold]
        if not len(raw):
            return []
        boxes = raw[:, :4].copy()
        boxes[:, :2] -= boxes[:, 2:] / 2
        indices = cv2.dnn.NMSBoxes(boxes.tolist(), raw[:, 4].tolist(), threshold, 0.7)
        found = []
        for i in indices[:100]:
            a, b, c, d = boxes[i]
            xyxy = np.clip(
                (np.array([a, b, a + c, b + d]) - [x, y, x, y]) / scale, 0, [w, h, w, h]
            )
            found.append(dict(xyxy=xyxy.tolist(), confidence=float(raw[i, 4])))
        return found

    def run(self, frames, threshold):
        boxes, previews = [], []
        total = 0
        for n, frame in enumerate(frames):
            start = time.perf_counter()
            found = self.predict(frame, threshold)
            total += time.perf_counter() - start
            for box in found:
                boxes.append(dict(frame=n, **box))
            previews.append(encode(frame, found, compact=bool(n)))
        if not previews:
            raise ValueError("No decodable frames")
        return dict(
            boxes=boxes,
            frames=n + 1,
            elapsed_ms=round(total * 1000, 2),
            threshold=threshold,
            annotated=previews[0],
            following_frames=previews[1:],
        )


def encode(frame, boxes, compact=False):
    im = frame.copy()
    for box in boxes:
        a, b, c, d = map(round, box["xyxy"])
        cv2.rectangle(im, (a, b), (c, d), (30, 115, 255), 2)
        label = f"Person {box['confidence']:.0%}"
        y = max(18, b)
        cv2.rectangle(im, (a, y - 18), (a + 95, y), (30, 115, 255), -1)
        cv2.putText(
            im,
            label,
            (a + 3, y - 4),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.46,
            (10, 18, 26),
            1,
            cv2.LINE_AA,
        )
    if compact:
        h, w = im.shape[:2]
        scale = min(1, 480 / max(w, h))
        im = cv2.resize(
            im,
            (max(1, round(w * scale)), max(1, round(h * scale))),
            interpolation=cv2.INTER_AREA,
        )
    return (
        "data:image/jpeg;base64,"
        + base64.b64encode(
            cv2.imencode(".jpg", im, [cv2.IMWRITE_JPEG_QUALITY, 74 if compact else 95])[
                1
            ]
        ).decode()
    )


def still(file):
    with Image.open(file, formats=["PNG", "JPEG", "WEBP"]) as im:
        if im.width * im.height > MAX_PIXELS:
            raise ValueError("Image exceeds 8 MP")
        yield cv2.cvtColor(
            np.asarray(ImageOps.exif_transpose(im).convert("RGB")), cv2.COLOR_RGB2BGR
        )


def clip(file):
    if file.read(12)[4:8] != b"ftyp":
        raise ValueError("Expected MP4")
    file.seek(0)
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "video.mp4"
        import shutil

        with path.open("wb") as out:
            shutil.copyfileobj(file, out)
        cap = cv2.VideoCapture(str(path), cv2.CAP_FFMPEG)
        try:
            w, h = (
                cap.get(k)
                for k in (cv2.CAP_PROP_FRAME_WIDTH, cv2.CAP_PROP_FRAME_HEIGHT)
            )
            if (
                not (0 < w * h <= 2073600)
                or cap.get(cv2.CAP_PROP_FRAME_COUNT) > MAX_FRAMES
            ):
                raise ValueError("Unsupported resolution or duration")
            for i in range(MAX_FRAMES + 1):
                ok, frame = cap.read()
                if not ok:
                    break
                if i >= MAX_FRAMES or frame.shape[0] * frame.shape[1] > 2073600:
                    raise ValueError("Clip too large")
                yield frame
        finally:
            cap.release()
