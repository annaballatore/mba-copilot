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
    assert result["notes"] == "- Pricing notes" and result["topic"] == ""
    assert result["passages"] == 1 and result["slides"] == ""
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
    assert result["notes"] == "**Takeaway:** CLV."
    assert result["topic"] == "Customer lifetime value"
    # Other kinds of file are left exactly as written.
    other = client.post(
        "/review/notes", headers=HEADERS, json={"id": "s1", "kind": "readings"}
    ).json()
    assert other["notes"].startswith("Topic:") and other["topic"] == ""


def test_slide_numbers_come_only_from_the_decks_own_markers() -> None:
    """Slide numbers come only from the decks own markers."""
    deck = ["--- Slide 1 ---\nIntro", "--- Slide 2 ---\nPricing\n\n--- Slide 3 ---\nCost"]
    assert backend._slide_span(deck) == "1\u20133"
    assert backend._slide_span(["no markers in a PDF"]) == ""
    # A passage that starts partway through slide 4 still belongs to slide 4.
    assert backend._passage_slides("more of it\n--- Slide 5 ---\nNext") == "4\u20135"
    assert backend._passage_slides("--- Slide 5 ---\nNext") == "5"
    assert backend._passage_slides("plain page text") == ""


def test_notes_say_where_they_were_read(monkeypatch: pytest.MonkeyPatch) -> None:
    """Notes say where they were read."""
    deck = ["--- Slide 1 ---\nA", "--- Slide 2 ---\nB"]
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({"s1": deck}))
    monkeypatch.setattr(backend, "get_openai", lambda: _fake_openai("- notes", {}))
    result = client.post(
        "/review/notes", headers=HEADERS, json={"id": "s1", "kind": "slides"}
    ).json()
    assert (result["passages"], result["slides"]) == (2, "1\u20132")


def test_a_session_links_back_to_its_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """A session links back to its file, and never cites a page it doesnt have."""
    note = {"id": "s1", "passages": 8, "slides": "1\u201324"}
    line = backend._source_line("Session 1", note)
    assert line == "*Source: [Session 1, slides 1\u201324](source:s1)*"
    pdf = backend._source_line("Reading", {"id": "r1", "passages": 3, "slides": ""})
    assert "opening passages 1\u20133" in pdf and "slides" not in pdf
    assert backend._source_line("Session 1", {"title": "no id"}) == ""
    assert backend._source_line("X", {"id": "a b", "passages": 1}) == ""


def test_a_stated_count_is_made_to_match_its_list() -> None:
    """Six roles over five bullets becomes five roles."""
    text = (
        "AI plays six roles in the firm:\n\n- Analyst\n- Advisor\n- Agent\n- Auditor\n- Architect\n"
    )
    fixed = backend._fix_counts(text)
    assert fixed.startswith("AI plays five roles in the firm:")
    assert backend._fix_counts(fixed) == fixed  # Already right: left alone.
    digits = "The 3 stages are:\n1. Plan\n2. Build\n3. Run\n4. Review"
    assert backend._fix_counts(digits).startswith("The 4 stages are:")


def test_counts_are_left_alone_when_unclear() -> None:
    """Counts are left alone when unclear."""
    two_counts = "Three roles and four steps:\n- a\n- b"
    assert backend._fix_counts(two_counts) == two_counts
    no_list = "There are six roles in a firm."
    assert backend._fix_counts(no_list) == no_list


def test_a_diagram_title_count_matches_its_steps() -> None:
    """A diagram title count matches its steps."""
    line = '{"type":"flow","title":"Six stages of launch","steps":[{"label":"a"},{"label":"b"},{"label":"c"}]}'
    assert "Three stages of launch" in backend._fix_counts(line)
    untitled = '{"type":"flow","title":"Launch","steps":[{"label":"a"},{"label":"b"}]}'
    assert backend._fix_counts(untitled) == untitled


def test_search_returns_one_passage_per_file_with_its_source(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Search returns one passage per file with its source."""
    hits = [
        {
            "score": 0.8,
            "text": "--- Slide 7 ---\nPricing",
            "filename": "A/s.pptx",
            "document_id": "d1",
            "metadata": {"chunk_index": 2},
        },
        {
            "score": 0.7,
            "text": "second hit, same file",
            "filename": "A/s.pptx",
            "document_id": "d1",
            "metadata": {"chunk_index": 3},
        },
        {
            "score": 0.1,
            "text": "too weak",
            "filename": "A/w.pdf",
            "document_id": "d2",
            "metadata": {"chunk_index": 0},
        },
    ]
    monkeypatch.setattr(backend, "generate_embedding", lambda text: [0.0])
    monkeypatch.setattr(backend, "query_similar", lambda e, k, ids: hits)
    out = client.post("/search", headers=HEADERS, json={"query": "pricing"}).json()
    assert len(out["results"]) == 1
    first = out["results"][0]
    assert (first["document_id"], first["passage"], first["slides"]) == ("d1", 3, "7")
    assert client.post("/search", headers=HEADERS, json={"query": " "}).status_code == 400
    bad = {"query": "x", "document_ids": "nope"}
    assert client.post("/search", headers=HEADERS, json=bad).status_code == 400


def test_a_stalled_ai_service_gives_a_clear_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    """A stalled AI service gives a clear timeout, not endless loading."""

    def stalled(request: Any) -> Any:
        raise TimeoutError("Request timed out.")

    monkeypatch.setattr(backend, "_answer_question", stalled)
    res = client.post("/chat", headers=HEADERS, json={"message": "hi"})
    assert res.status_code == 504
    assert "too long" in res.json()["detail"]


def test_a_question_to_every_class_hears_from_several_classes() -> None:
    """A question to every class takes at most three passages from any one class."""
    hits = [{"filename": f"Econ (A) SP2026/f{i}.pdf", "score": 0.9 - i / 100} for i in range(6)]
    hits += [{"filename": "Marketing (B) SP2026/m.pdf", "score": 0.5}]
    spread = backend.spread_across_classes(hits)
    folders = [h["filename"].split("/")[0] for h in spread]
    assert folders.count("Econ (A) SP2026") == 3
    assert "Marketing (B) SP2026" in folders
    assert [h["score"] for h in spread] == sorted((h["score"] for h in spread), reverse=True)


def test_session_visual_returns_only_the_diagram(monkeypatch: pytest.MonkeyPatch) -> None:
    """The visual route keeps the diagram block and drops any chatter around it."""
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({"s1": ["Pricing slide"]}))
    diagram = '{"type":"flow","title":"Pricing","steps":[{"label":"A"},{"label":"B"}]}'
    reply = f"Here you go:\n```visual\n{diagram}\n```\nHope that helps"
    monkeypatch.setattr(backend, "get_openai", lambda: _fake_openai(reply, {}))
    result = client.post("/visual", headers=HEADERS, json={"id": "s1"}).json()
    assert result["visual"] == diagram


def test_session_visual_says_none_when_nothing_draws(monkeypatch: pytest.MonkeyPatch) -> None:
    """A NONE reply gives an empty visual, and bad or empty files are refused."""
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({"s1": ["Intro"]}))
    monkeypatch.setattr(backend, "get_openai", lambda: _fake_openai("NONE", {}))
    assert client.post("/visual", headers=HEADERS, json={"id": "s1"}).json()["visual"] == ""
    assert client.post("/visual", headers=HEADERS, json={"id": "a b"}).status_code == 400
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex({}))
    assert client.post("/visual", headers=HEADERS, json={"id": "gone"}).status_code == 422


def test_key_points_are_written_a_part_at_a_time(monkeypatch: pytest.MonkeyPatch) -> None:
    """Each request rewrites a few passages and says how many parts there are."""
    docs = {"s1": [f"passage {i}" for i in range(5)]}
    monkeypatch.setattr(backend, "get_pinecone_index", lambda: FakeIndex(docs))
    seen: dict[str, Any] = {}
    monkeypatch.setattr(backend, "get_openai", lambda: _fake_openai("### A\n- b", seen))
    result = client.post("/keypoints", headers=HEADERS, json={"id": "s1", "part": 1}).json()
    assert result == {"text": "### A\n- b", "parts": 2}
    assert "passage 3" in seen["prompt"] and "passage 0" not in seen["prompt"]
    past = {"id": "s1", "part": 2}
    assert client.post("/keypoints", headers=HEADERS, json=past).status_code == 422


def test_contacts_match_professors_and_leave_out_the_rest(monkeypatch: pytest.MonkeyPatch) -> None:
    """Emails fitting a professor's name are kept, shown in each of their classes."""
    docs = [
        {"id": "a", "filename": "Marketing (Kristen Lane) SP2026/Syllabus.pdf"},
        {"id": "b", "filename": "Marketing (Kristen Lane) SP2026/Session 1.pdf"},
        {"id": "c", "filename": "Family A (Gaia Marchisio) FA2026/Slides.pdf"},
        {"id": "d", "filename": "Family B (Gaia Marchisio) SU2026/Slides.pdf"},
    ]
    texts = {
        "a": ["Write kel2167@columbia.edu, TA: jchen27@x.edu, helpdesk support@x.edu"],
        "b": ["Author: j.smith@journal.com, aa249@duke.edu"],
        "c": ["Reach Gaia at gm3055@gsb.columbia.edu"],
        "d": ["Nothing here"],
    }
    monkeypatch.setattr(backend, "list_documents", lambda: docs)
    monkeypatch.setattr(backend, "_read_chunks", lambda i, first=None: (i, texts[i]))
    result = client.get("/contacts", headers=HEADERS).json()
    assert result == {
        "classes": {
            "Marketing (Kristen Lane) SP2026": ["kel2167@columbia.edu"],
            "Family A (Gaia Marchisio) FA2026": ["gm3055@gsb.columbia.edu"],
            "Family B (Gaia Marchisio) SU2026": ["gm3055@gsb.columbia.edu"],
        }
    }


def test_syllabus_page_emails_are_read_and_assistants_left_out() -> None:
    """Emails come from a Canvas syllabus page's text and links; student assistants don't."""
    html = (
        "<p><strong>Email:</strong> <a href='mailto:md4721@columbia.edu'>md4721@columbia.edu</a></p>"
        "<p>Email: gm3055&#64;gsb.columbia.edu</p><p>TA: jsmith27@gsb.columbia.edu</p>"
    )
    assert backend._emails_in_html(html) == ["gm3055@gsb.columbia.edu", "md4721@columbia.edu"]


def test_canvas_teachers_lists_names_and_only_shared_emails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Each course's teachers come back; an email is given only when Canvas shows one."""
    monkeypatch.setenv("CANVAS_URL", "https://canvas.example.edu")
    monkeypatch.setenv("CANVAS_TOKEN", "t")

    async def fake_pages(
        client: Any, base: str, token: str, path: str, params: dict[str, Any]
    ) -> list[Any]:
        if path == "/api/v1/courses":
            return (
                [
                    {
                        "id": 1,
                        "name": "Marketing SP2026",
                        "syllabus_body": "Mail kel2167@columbia.edu",
                    }
                ]
                if params["enrollment_state"] == "active"
                else []
            )
        return [{"name": "Kristen Lane", "email": "kel2167@columbia.edu"}, {"name": "Pat Ta"}]

    monkeypatch.setattr(backend, "_canvas_pages", fake_pages)
    result = client.get("/canvas/teachers", headers=HEADERS).json()
    assert result == {
        "courses": [
            {
                "name": "Marketing SP2026",
                "emails": ["kel2167@columbia.edu"],
                "teachers": [
                    {"name": "Kristen Lane", "email": "kel2167@columbia.edu"},
                    {"name": "Pat Ta", "email": None},
                ],
            }
        ]
    }
