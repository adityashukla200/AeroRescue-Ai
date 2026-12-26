"""Offline contract checks require the private export and a configured .env."""

from fastapi.testclient import TestClient
from main import app, auth
import cv2
import numpy as np


def test_playback(tmp_path):
    path = tmp_path / "short.mp4"
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), 5, (80, 64))
    try:
        for value in (10, 90, 180):
            writer.write(np.full((64, 80, 3), value, dtype=np.uint8))
    finally:
        writer.release()
    with TestClient(app) as client:
        app.dependency_overrides[auth] = lambda: {}
        try:
            response = client.post(
                "/detect/video", files={"file": ("short.mp4", path.read_bytes())}
            )
            assert response.status_code == 200
            result = response.json()
            assert result["fps"] == 5
            assert result["frames"] == len(result["original_frames"]) == 3
            assert len(result["following_frames"]) == 2
            assert len(set(result["original_frames"])) == 3
            assert all(
                src.startswith("data:image/jpeg;base64,")
                for src in result["original_frames"]
            )
        finally:
            app.dependency_overrides.clear()


def test_contract():
    with TestClient(app) as client:
        assert client.get("/health").json()["model"]
        assert len(client.get("/model-info").json()["training"]) == 10
        assert client.get("/missions").status_code == 401
        assert (
            client.post(
                "/detect/image", files={"file": ("test.jpg", b"bad")}
            ).status_code
            == 401
        )
        app.dependency_overrides[auth] = lambda: {}
        try:
            for kind in ("image", "video"):
                assert (
                    client.post(
                        "/detect/" + kind, files={"file": ("test", b"bad")}
                    ).status_code
                    == 422
                )
                assert (
                    client.post(
                        "/detect/" + kind + "?threshold=2",
                        files={"file": ("test", b"bad")},
                    ).status_code
                    == 422
                )
            assert client.post("/missions", json={"lat": 100}).status_code == 422
            assert (
                client.post(
                    "/detect/image", files={"file": ("test", b"x" * 8388609)}
                ).status_code
                == 413
            )
        finally:
            app.dependency_overrides.clear()
