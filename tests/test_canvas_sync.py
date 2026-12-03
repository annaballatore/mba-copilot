"""Tests for the Canvas sync routes."""

from __future__ import annotations

import hashlib
from typing import Any

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from serverless.backend import index as backend

SECRET = "test-secret"
HEADERS = {"X-Internal-Auth": hashlib.sha256(SECRET.encode()).hexdigest()}


@pytest.fixture(autouse=True)
def _env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Env."""
    monkeypatch.setenv("AUTH_SECRET", SECRET)
    monkeypatch.delenv("CANVAS_URL", raising=False)
    monkeypatch.delenv("CANVAS_TOKEN", raising=False)
    monkeypatch.delenv("CANVAS_EXCLUDE_COURSES", raising=False)


@pytest.fixture
def connected(monkeypatch: pytest.MonkeyPatch) -> None:
    """Connected."""
    monkeypatch.setenv("CANVAS_URL", "https://canvas.example.edu/")
    monkeypatch.setenv("CANVAS_TOKEN", "tok-secret")


client = TestClient(backend.app)


def test_status_says_not_connected_without_settings() -> None:
    """Status says not connected without settings."""
    response = client.get("/canvas/status", headers=HEADERS)
    assert response.json() == {"connected": False, "reason": "Not connected"}


def test_status_needs_https_address(monkeypatch: pytest.MonkeyPatch) -> None:
    """Status needs https address."""
    monkeypatch.setenv("CANVAS_URL", "http://canvas.example.edu")
    monkeypatch.setenv("CANVAS_TOKEN", "tok-secret")
    assert client.get("/canvas/status", headers=HEADERS).json()["connected"] is False


def test_routes_refuse_when_not_connected() -> None:
    """Routes refuse when not connected."""
    assert client.get("/canvas/courses", headers=HEADERS).status_code == 409
    assert client.post("/canvas/plan", headers=HEADERS, json={"course_id": 1}).status_code == 409
    body = {"file_id": 1, "path": "A/b.pdf"}
    assert client.post("/canvas/extract", headers=HEADERS, json=body).status_code == 409


def test_routes_need_the_internal_token(connected: None) -> None:
    """Routes need the internal token."""
    assert client.get("/canvas/status").status_code == 401


def test_status_never_returns_the_token(connected: None, monkeypatch: pytest.MonkeyPatch) -> None:
    """Status never returns the token."""

    class FakeClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> FakeClient:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def get(self, *args: Any, **kwargs: Any) -> httpx.Response:
            return httpx.Response(200, json={"id": 1}, request=httpx.Request("GET", "https://x"))

    monkeypatch.setattr(backend.httpx, "AsyncClient", FakeClient)
    body = client.get("/canvas/status", headers=HEADERS).json()
    assert body == {"connected": True, "host": "canvas.example.edu"}
    assert "tok-secret" not in str(body)


def test_names_become_single_path_segments() -> None:
    """Names become single path segments."""
    assert backend._canvas_name("Lead: People/Teams ") == "Lead_ People_Teams"
    assert len(backend._canvas_name("x" * 300)) == 100


def test_a_long_file_name_keeps_its_extension() -> None:
    """A long file name keeps its extension."""
    name = backend._canvas_file_name("x" * 300 + ".pdf")
    assert len(name) == 100
    assert name.endswith("x.pdf")
    assert backend._canvas_file_name("short.pdf") == "short.pdf"


def test_a_file_missing_from_storage_is_new() -> None:
    """A file missing from storage is new."""
    assert backend._canvas_change({"modified_at": "2026-01-01T00:00:00Z"}, []) == "new"


def test_a_file_changed_after_it_was_stored_is_updated() -> None:
    """A file changed after it was stored is updated."""
    stored = [{"id": "d1", "uploaded_at": "2026-03-01T00:00:00+00:00"}]
    file = {"modified_at": "2026-04-01T00:00:00Z"}
    assert backend._canvas_change(file, stored) == "updated"


def test_a_file_not_changed_since_it_was_stored_is_left_alone() -> None:
    """A file not changed since it was stored is left alone."""
    stored = [{"id": "d1", "uploaded_at": "2026-03-01T00:00:00+00:00"}]
    assert backend._canvas_change({"modified_at": "2026-02-01T00:00:00Z"}, stored) is None
    assert backend._canvas_change({}, stored) is None


def test_plan_sorts_files_into_new_updated_and_unchanged(
    connected: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Plan sorts files into new updated and unchanged."""
    files = [
        {"id": 1, "filename": "new.pdf", "url": "https://u", "modified_at": "2026-01-01T00:00:00Z"},
        {"id": 2, "filename": "old.pdf", "url": "https://u", "modified_at": "2026-05-01T00:00:00Z"},
        {
            "id": 3,
            "filename": "same.pdf",
            "url": "https://u",
            "modified_at": "2026-01-01T00:00:00Z",
        },
        {"id": 4, "filename": "locked.pdf", "url": "", "modified_at": "2026-01-01T00:00:00Z"},
        {"id": 5, "filename": "movie.mp4", "url": "https://u"},
    ]

    class FakeClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> FakeClient:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def get(self, *args: Any, **kwargs: Any) -> httpx.Response:
            request = httpx.Request("GET", "https://x")
            return httpx.Response(200, json={"name": "Lead: People"}, request=request)

    async def fake_pages(*args: Any, **kwargs: Any) -> list[Any]:
        return files

    stored = {
        "Lead_ People/old.pdf": [{"id": "d2", "uploaded_at": "2026-03-01T00:00:00+00:00"}],
        "Lead_ People/same.pdf": [{"id": "d3", "uploaded_at": "2026-03-01T00:00:00+00:00"}],
    }
    monkeypatch.setattr(backend.httpx, "AsyncClient", FakeClient)
    monkeypatch.setattr(backend, "_canvas_pages", fake_pages)
    monkeypatch.setattr(backend, "_stored_versions", lambda path: stored.get(path, []))

    body = client.post("/canvas/plan", headers=HEADERS, json={"course_id": 7}).json()
    assert [(i["path"], i["kind"], i["replace_ids"]) for i in body["items"]] == [
        ("Lead_ People/new.pdf", "new", []),
        ("Lead_ People/old.pdf", "updated", ["d2"]),
    ]
    assert body["unchanged"] == 1
    assert body["unsupported"] == 1
    assert body["locked"] == ["locked.pdf"]


def test_plan_needs_a_course_id(connected: None) -> None:
    """Plan needs a course id."""
    assert client.post("/canvas/plan", headers=HEADERS, json={}).status_code == 400


def test_extract_checks_its_input(connected: None) -> None:
    """Extract checks its input."""

    def post(body: dict[str, Any]) -> int:
        return client.post("/canvas/extract", headers=HEADERS, json=body).status_code

    assert post({"path": "A/b.pdf"}) == 400
    assert post({"file_id": True, "path": "A/b.pdf"}) == 400
    assert post({"file_id": 1, "path": "../b.pdf"}) == 400
    assert post({"file_id": 1, "path": "A/b.exe"}) == 400


def test_extract_answers_no_text_for_a_scan(
    connected: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Extract answers no text for a scan."""

    async def fake_download(*args: Any) -> bytes:
        return b"%PDF"

    async def no_content(*args: Any, **kwargs: Any) -> dict[str, Any]:
        raise HTTPException(status_code=400, detail="No content to process")

    monkeypatch.setattr(backend, "_canvas_download", fake_download)
    monkeypatch.setattr(backend, "_extract_and_dedupe", no_content)
    response = client.post(
        "/canvas/extract", headers=HEADERS, json={"file_id": 1, "path": "A/b.pdf"}
    )
    assert response.json() == {"no_text": True}


def test_extract_returns_chunks_like_an_upload(
    connected: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Extract returns chunks like an upload."""
    seen: dict[str, Any] = {}

    async def fake_download(base: str, token: str, file_id: int) -> bytes:
        seen["args"] = (base, file_id)
        return b"hello"

    async def fake_extract(file_obj: Any, name: str, *, replace_ids: Any = ()) -> dict[str, Any]:
        seen["extract"] = (name, list(replace_ids))
        return {"document_id": "d9", "chunks": []}

    monkeypatch.setattr(backend, "_canvas_download", fake_download)
    monkeypatch.setattr(backend, "_extract_and_dedupe", fake_extract)
    body = {"file_id": 3, "path": "Lead_ People/old.pdf", "replace_ids": ["d2"]}
    response = client.post("/canvas/extract", headers=HEADERS, json=body)
    assert response.json()["document_id"] == "d9"
    assert seen["args"] == ("https://canvas.example.edu", 3)
    assert seen["extract"] == ("Lead_ People/old.pdf", ["d2"])
