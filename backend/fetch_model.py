"""Render build step. Don't log the signed URL (even on failure)."""

import hashlib
import os
from pathlib import Path
import httpx

try:
    url = os.environ["MODEL_URL"]
    assert url.startswith(
        os.environ["SUPABASE_URL"] + "/storage/v1/object/sign/aero-models/"
    )
    response = httpx.get(url, timeout=90)
    response.raise_for_status()
    if hashlib.sha256(response.content).hexdigest() != os.environ["MODEL_SHA256"]:
        raise ValueError
    Path("best.onnx").write_bytes(response.content)
    print("Verified model artifact")
except Exception:
    raise SystemExit(
        "Private model download or digest verification failed. Check MODEL_URL and MODEL_SHA256."
    ) from None
