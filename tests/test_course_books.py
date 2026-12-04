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


def _fake_openai(reply: str, seen: dict[str, Any]) -> Any:
    """A chat client that records the last prompt and answers ``reply``."""

    def create(**kwargs: Any) -> Any:
        seen["system"] = kwargs["messages"][0]["content"]
        seen["prompt"] = kwargs["messages"][1]["content"]
        seen["max_tokens"] = kwargs["max_tokens"]
        seen.setdefault("systems", []).append(kwargs["messages"][0]["content"])
        message = SimpleNamespace(content=reply)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])

    return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))


def test_notes_are_taken_from_one_files_opening(monkeypatch: pytest.MonkeyPatch) -> None:
    """Notes are taken from one files opening."""
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({"s1": ["Pricing slide"]}))
    seen: dict[str, Any] = {}
    monkeypatch.setattr(backend, "get_openai", lambda: _fake_openai("- Pricing notes", seen))
    body = {"id": "s1", "kind": "slides"}
    result = client.post("/review/notes", headers=HEADERS, json=body).json()
    assert result == {"notes": "- Pricing notes", "topic": ""}
    assert "Pricing slide" in seen["prompt"]


def test_notes_refuse_a_bad_request_or_empty_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """Notes refuse a bad request or empty file."""
    bad = {"id": "s1", "kind": "assignments"}
    assert client.post("/review/notes", headers=HEADERS, json=bad).status_code == 400
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({}))
    gone = {"id": "gone", "kind": "slides"}
    assert client.post("/review/notes", headers=HEADERS, json=gone).status_code == 422


def test_compose_needs_a_single_class_folder() -> None:
    """Compose needs a single class folder."""
    notes = [{"kind": "slides", "title": "S1", "notes": "x"}]
    body = {"folder": "A/B", "notes": notes}
    assert client.post("/review/compose", headers=HEADERS, json=body).status_code == 400


def test_compose_refuses_bad_or_empty_notes() -> None:
    """Compose refuses bad or empty notes."""
    folder = "Marketing (A) SP2026"
    assert (
        client.post("/review/compose", headers=HEADERS, json={"folder": folder}).status_code == 400
    )
    empty = {"folder": folder, "notes": [{"kind": "slides", "title": "S", "notes": "  "}]}
    assert client.post("/review/compose", headers=HEADERS, json=empty).status_code == 422


def test_review_is_written_saved_and_replaces_the_old_one(monkeypatch: pytest.MonkeyPatch) -> None:
    """Review is written saved and replaces the old one."""
    seen: dict[str, Any] = {}
    monkeypatch.setattr(backend, "get_openai", lambda: _fake_openai("# Review\n\nPricing.", seen))
    monkeypatch.setattr(backend, "_stored_versions", lambda path: [{"id": "old-review"}])
    stored: list[Any] = []
    deleted: list[str] = []

    async def embed(*args: Any) -> int:
        stored.append(args)
        return 1

    monkeypatch.setattr(backend, "_embed_and_store", embed)
    monkeypatch.setattr(backend, "delete_document", deleted.append)

    folder = "Marketing (A) SP2026"
    notes = [
        {"kind": "syllabus", "title": "Syllabus", "notes": "Twelve sessions"},
        {"kind": "slides", "title": "Session 1", "notes": "Pricing notes"},
    ]
    result = client.post(
        "/review/compose", headers=HEADERS, json={"folder": folder, "notes": notes}
    ).json()

    assert "Pricing notes" in seen["prompt"]
    assert len(seen["systems"]) == 4  # intro, frameworks, terms and quiz, written together
    assert any("Test yourself" in system for system in seen["systems"])
    assert "### Session 1\n\nPricing notes" in result["text"]
    assert "## Session by session" in result["text"]
    assert result["filename"] == f"{folder}/Quick Review.md"
    assert result["replaced_ids"] == ["old-review"]
    assert deleted == ["old-review"]
    assert stored[0][1] == f"{folder}/Quick Review.md"
    assert "Pricing." in result["text"]


def test_split_paragraphs_round_trips_and_respects_the_size() -> None:
    """Split paragraphs round trips and respects the size."""
    text = "\n\n".join(f"Paragraph {i} " + "word " * 40 for i in range(30))
    pieces = backend._split_paragraphs(text, 300)
    assert len(pieces) > 1
    assert "\n\n".join(pieces) == text
    assert backend._split_paragraphs("one", 300) == ["one"]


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


def test_tidy_review_closes_a_diagram_that_lost_its_closing_fence() -> None:
    """Tidy review closes a diagram that lost its closing fence."""
    text = 'Intro\n```visual\n{"type":"flow"}\n\n### Next\nBody'
    assert backend._tidy_review(text) == 'Intro\n```visual\n{"type":"flow"}\n```\n\n### Next\nBody'


def test_tidy_review_leaves_a_good_diagram_alone() -> None:
    """Tidy review leaves a good diagram alone."""
    text = 'A\n```visual\n{"type":"flow"}\n```\nB'
    assert backend._tidy_review(text) == text


def test_tidy_review_closes_a_diagram_at_the_end() -> None:
    """Tidy review closes a diagram at the end."""
    assert backend._tidy_review('```visual\n{"a":1}').endswith("\n```")


def test_tidy_review_cuts_a_heading_that_echoes_the_instructions() -> None:
    """Tidy review cuts a heading that echoes the instructions."""
    text = "## Test yourself: 10 questions mixing recall\n1. Q?\nAnswer: A.\n## Key terms:\n- x"
    assert backend._tidy_review(text) == "## Test yourself\n1. Q?\nAnswer: A.\n## Key terms\n- x"


def test_each_session_is_nudged_to_a_different_diagram(monkeypatch: pytest.MonkeyPatch) -> None:
    """Each session is nudged to a different diagram."""
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({"s1": ["Slide"]}))
    seen: dict[str, Any] = {}
    monkeypatch.setattr(backend, "get_openai", lambda: _fake_openai("notes", seen))
    client.post("/review/notes", headers=HEADERS, json={"id": "s1", "kind": "slides", "variety": 0})
    first = seen["prompt"]
    client.post("/review/notes", headers=HEADERS, json={"id": "s1", "kind": "slides", "variety": 1})
    assert "prefer compare" in first
    assert "prefer table" in seen["prompt"]
    client.post("/review/notes", headers=HEADERS, json={"id": "s1", "kind": "slides"})
    assert "prefer" not in seen["prompt"]


def test_a_diagram_shown_before_is_dropped_from_a_later_session() -> None:
    """A diagram shown before is dropped from a later session."""
    diagram = '```visual\n{"type":"flow","title":"Steps","steps":[]}\n```\n'
    first = f"### One\n\n**Framework:**\n{diagram}Text one"
    second = f"### Two\n\n**Framework:**\n{diagram}Text two"
    kept, dropped = backend._drop_repeat_diagrams([first, second])
    assert kept == first
    assert dropped == "### Two\n\nText two"


def test_untitled_and_unreadable_diagrams_are_always_kept() -> None:
    """Untitled and unreadable diagrams are always kept."""
    untitled = '```visual\n{"type":"flow"}\n```\n'
    broken = "```visual\nnot json\n```\n"
    sections = [untitled, untitled, broken, broken]
    assert backend._drop_repeat_diagrams(sections) == sections


def test_same_title_in_a_different_type_is_a_different_diagram() -> None:
    """Same title in a different type is a different diagram."""
    one = '```visual\n{"type":"flow","title":"Pricing"}\n```\n'
    two = '```visual\n{"type":"compare","title":"Pricing"}\n```\n'
    assert backend._drop_repeat_diagrams([one, two]) == [one, two]


def test_a_slides_topic_line_is_split_off_for_the_heading(monkeypatch: pytest.MonkeyPatch) -> None:
    """A slides topic line is split off for the heading."""
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({"s1": ["Slide"]}))
    reply = "Topic: Customer lifetime value\n**Takeaway:** CLV."
    monkeypatch.setattr(backend, "get_openai", lambda: _fake_openai(reply, {}))
    result = client.post(
        "/review/notes", headers=HEADERS, json={"id": "s1", "kind": "slides"}
    ).json()
    assert result == {"notes": "**Takeaway:** CLV.", "topic": "Customer lifetime value"}
    # Other kinds of file are left exactly as written.
    other = client.post(
        "/review/notes", headers=HEADERS, json={"id": "s1", "kind": "readings"}
    ).json()
    assert other["notes"].startswith("Topic:") and other["topic"] == ""
