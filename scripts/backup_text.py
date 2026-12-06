"""Save the searchable text of every document, and every Quick Review, as plain files.

Run from the project folder (the keys are read without being shown):
  uv run --env-file .env python scripts/backup_text.py <folder to write to>

Writes ``<class folder>/<file name>.txt`` for each document and ``<class folder>/Quick Review.md``
for each review, so the text Afterclass searches survives even if the search database is lost.
Prints counts only. A second run rewrites the same files.
"""

import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, ".")
from serverless.backend import index as backend

_UNSAFE = re.compile(r'[<>:"|?*\x00-\x1f]')


def _safe(name: str) -> str:
    """A file or folder name that works on any computer."""
    return _UNSAFE.sub("_", name).strip(" .") or "untitled"


def _target(out_dir: Path, filename: str) -> Path:
    """Where one document's text goes."""
    parts = [_safe(part) for part in filename.split("/") if part]
    name = parts[-1]
    if name != backend.REVIEW_FILE_NAME:
        name = f"{name}.txt"
    return out_dir.joinpath(*parts[:-1], name)


def _save(out_dir: Path, doc: dict) -> bool:
    """Write one document; False when it has no stored text."""
    _, chunks = backend._read_chunks(str(doc["id"]))
    if not chunks:
        return False
    target = _target(out_dir, str(doc["filename"]))
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("\n\n".join(chunks), encoding="utf-8")
    return True


def main(out_dir: Path) -> int:
    """Back up every document; return how many were written."""
    docs = [d for d in backend.list_documents() if d.get("filename")]
    saved = failed = 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        for doc, result in zip(docs, pool.map(lambda d: _try(out_dir, d), docs), strict=True):
            if result is True:
                saved += 1
            else:
                failed += 1
                print(f"  could not save: {str(doc['filename'])[:70]}")
    print(f"{saved} documents saved to {out_dir}; {failed} could not be saved")
    return 0 if failed == 0 else 1


def _try(out_dir: Path, doc: dict) -> bool:
    """``_save`` that reports an error as False so one bad file can't stop the backup."""
    try:
        return _save(out_dir, doc)
    except Exception:
        return False


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(Path(sys.argv[1])))
