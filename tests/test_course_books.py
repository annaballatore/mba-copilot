"""Tests for the course book routes: reading a document back, and the saved class review."""

from __future__ import annotations

import hashlib
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from serverless.backend import index as backend

SECRET = "test-secret"
HEADERS = {"X-Internal-Auth": hashlib.sha256(SECRET.encode()).hexdigest()}
client = TestClient(backend.app)


@pytest.fixture(autouse=True)
def _env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Env."""
    monkeypatch.setenv("AUTH_SECRET", SECRET)


class FakeIndex:
    """Just enough of a Pinecone index to fetch stored passages."""

    def __init__(self, documents: dict[str, list[str]]) -> None:
        """Documents maps a document ID to its passage texts."""
        self.documents = documents

    def fetch(self, ids: list[str]) -> Any:
        """Fetch."""
        vectors = {}
        for vector_id in ids:
            document_id, _, number = vector_id.rpartition("_chunk_")
            texts = self.documents.get(document_id, [])
            if int(number) < len(texts):
                vectors[vector_id] = SimpleNamespace(
                    metadata={
                        "text": texts[int(number)],
                        "chunk_index": int(number),
                        "total_chunks": len(texts),
                        "filename": f"Marketing (A) SP2026/{document_id}.pdf",
                    }
                )
        return SimpleNamespace(vectors=vectors)


def test_reads_a_document_back_in_order(monkeypatch: pytest.MonkeyPatch) -> None:
    """Reads a document back in order."""
    fake = FakeIndex({"doc1": ["one", "two", "three"]})
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: fake)
    body = client.get("/documents/doc1/text", headers=HEADERS).json()
    assert body["chunks"] == ["one", "two", "three"]
    assert body["filename"].endswith("doc1.pdf")


def test_first_limits_how_many_passages_are_read(monkeypatch: pytest.MonkeyPatch) -> None:
    """First limits how many passages are read."""
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({"d": ["a", "b", "c"]}))
    assert backend._read_chunks("d", first=2)[1] == ["a", "b"]


def test_unknown_document_is_a_404(monkeypatch: pytest.MonkeyPatch) -> None:
    """Unknown document is a 404."""
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({}))
    assert client.get("/documents/nope/text", headers=HEADERS).status_code == 404


def test_odd_document_ids_are_refused() -> None:
    """Odd document ids are refused."""
    assert client.get("/documents/a%20b/text", headers=HEADERS).status_code == 400


def test_review_picks_respect_each_kinds_limit() -> None:
    """Review picks respect each kinds limit."""
    sources = [{"id": f"s{i}", "kind": "slides"} for i in range(50)]
    sources += [{"id": "syl", "kind": "syllabus"}, {"id": "x", "kind": "assignments"}]
    picks = backend._review_picks(sources)
    assert picks[0] == ("syllabus", "syl")
    assert sum(kind == "slides" for kind, _ in picks) == backend.REVIEW_MAX_FILES["slides"]
    assert all(kind != "assignments" for kind, _ in picks)


def test_review_picks_refuse_a_bad_list() -> None:
    """Review picks refuse a bad list."""
    from fastapi import HTTPException

    with pytest.raises(HTTPException):
        backend._review_picks("not a list")


def test_review_needs_a_single_class_folder() -> None:
    """Review needs a single class folder."""
    response = client.post(
        "/review/generate", headers=HEADERS, json={"folder": "A/B", "sources": []}
    )
    assert response.status_code == 400


def test_review_needs_readable_files(monkeypatch: pytest.MonkeyPatch) -> None:
    """Review needs readable files."""
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({}))
    body = {"folder": "Marketing (A) SP2026", "sources": [{"id": "gone", "kind": "slides"}]}
    assert client.post("/review/generate", headers=HEADERS, json=body).status_code == 422


def test_review_is_written_saved_and_replaces_the_old_one(monkeypatch: pytest.MonkeyPatch) -> None:
    """Review is written saved and replaces the old one."""
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({"s1": ["Pricing slide"]}))
    seen: dict[str, Any] = {}

    def create(**kwargs: Any) -> Any:
        seen["prompt"] = kwargs["messages"][1]["content"]
        message = SimpleNamespace(content="## What this class was about\nPricing.")
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])

    fake_openai = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    monkeypatch.setattr(backend, "get_openai", lambda: fake_openai)
    monkeypatch.setattr(backend, "_stored_versions", lambda path: [{"id": "old-review"}])
    stored: list[Any] = []
    deleted: list[str] = []

    async def embed(*args: Any) -> int:
        stored.append(args)
        return 1

    monkeypatch.setattr(backend, "_embed_and_store", embed)
    monkeypatch.setattr(backend, "delete_document", deleted.append)

    folder = "Marketing (A) SP2026"
    body = {"folder": folder, "sources": [{"id": "s1", "kind": "slides"}]}
    result = client.post("/review/generate", headers=HEADERS, json=body).json()

    assert "Pricing slide" in seen["prompt"]
    assert result["filename"] == f"{folder}/Quick Review.md"
    assert result["replaced_ids"] == ["old-review"]
    assert deleted == ["old-review"]
    assert stored[0][1] == f"{folder}/Quick Review.md"
    assert "Pricing." in result["text"]


class LimitedIndex:
    """An index that applies the first-chunk and passage-count filter, and caps results at 1000."""

    def __init__(self, passage_counts: list[int]) -> None:
        """One document per entry, with that many passages."""
        self.records = [
            SimpleNamespace(
                metadata={
                    "document_id": f"doc{i}",
                    "filename": f"Course/file{i}.pdf",
                    "total_chunks": count,
                    "uploaded_at": "2026-01-01",
                }
            )
            for i, count in enumerate(passage_counts)
        ]

    def query(self, **kwargs: Any) -> Any:
        """Query."""
        bounds = kwargs["filter"]["total_chunks"]
        found = [
            r for r in self.records if bounds["$gte"] <= r.metadata["total_chunks"] < bounds["$lt"]
        ]
        return SimpleNamespace(matches=found[: kwargs["top_k"]])


def test_lists_more_documents_than_one_query_can_return(monkeypatch: pytest.MonkeyPatch) -> None:
    """Lists more documents than one query can return."""
    # 1,400 files in one group (more than a single query returns) plus others.
    index = LimitedIndex([3] * 700 + [4] * 700 + [2] * 10 + [7] * 5 + [40] * 3)
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: index)
    listed = backend.list_documents()
    assert len(listed) == 1418
    assert len({d["id"] for d in listed}) == 1418


def test_lists_a_small_library(monkeypatch: pytest.MonkeyPatch) -> None:
    """Lists a small library."""
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: LimitedIndex([1, 3, 12]))
    assert {d["chunks"] for d in backend.list_documents()} == {1, 3, 12}
