"""Offline contract checks require the private export and a configured .env."""

from fastapi.testclient import TestClient
from main import app, auth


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
