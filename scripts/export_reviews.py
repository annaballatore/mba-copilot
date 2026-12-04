"""Save every class's Quick Review from the copilot as a Markdown file, for the archive.

Run from the project folder (the keys are read without being shown):
  uv run --env-file .env python scripts/export_reviews.py <folder to write to>

Writes one "<class folder name>.md" per class that has a Quick Review. Prints names only.
"""

import sys
from pathlib import Path

sys.path.insert(0, ".")
from serverless.backend import index as backend


def main(out_dir: Path) -> int:
    """Write each saved review to ``out_dir``; return how many were written."""
    out_dir.mkdir(parents=True, exist_ok=True)
    written = 0
    for doc in backend.list_documents():
        filename = str(doc.get("filename") or "")
        folder, _, name = filename.rpartition("/")
        if name != backend.REVIEW_FILE_NAME or not folder or "/" in folder:
            continue
        _, chunks = backend._read_chunks(str(doc["id"]))
        if chunks:
            (out_dir / f"{folder}.md").write_text("\n\n".join(chunks), encoding="utf-8")
            written += 1
            print(f"✓ {folder}")
    print(f"{written} quick reviews saved to {out_dir}")
    return written


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: export_reviews.py <folder to write to>")
    main(Path(sys.argv[1]))
