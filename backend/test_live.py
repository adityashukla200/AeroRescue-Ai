"""Opt-in, authenticated CRUD and isolation checks with two disposable accounts."""

import json
import os
from pathlib import Path
import httpx
import pytest
from main import url, key


@pytest.mark.skipif(
    not os.getenv("QA_API"), reason="QA_API and disposable test users required"
)
def test_ownership():
    def session(name):
        creds = json.loads(Path(os.environ[name]).read_text())
        auth = httpx.post(
            url + "/auth/v1/token?grant_type=password",
            json=creds,
            headers={"apikey": key},
            timeout=30,
        )
        auth.raise_for_status()
        return httpx.Client(
            base_url=os.environ["QA_API"],
            timeout=100,
            headers={
                "Authorization": "Bearer " + auth.json()["access_token"],
                "apikey": key,
                "Prefer": "return=representation",
            },
        )

    with session("QA_ACCOUNT") as owner, session("QA_SECOND") as other:
        assert owner.get("/health").json()["model"]
        assert owner.get("/docs").is_success
        m = (
            owner.post(
                "/missions",
                json={
                    "name": "QA access isolation",
                    "mode": "Flood",
                    "area": "Test only",
                },
            )
            .raise_for_status()
            .json()["id"]
        )
        path = "/missions/" + m
        direct = url + "/rest/v1/missions?id=eq." + m
        try:
            assert owner.get(path).json()["id"] == m
            assert (
                owner.patch(path, json={"status": "Completed"}).json()["status"]
                == "Completed"
            )
            assert other.get(path).status_code == 404
            assert other.patch(path, json={"name": "Other"}).status_code == 404
            assert other.get(direct).raise_for_status().json() == []
            assert other.delete(direct).raise_for_status().json() == []
        finally:
            owner.delete(direct).raise_for_status()
        assert owner.get(path).status_code == 404
