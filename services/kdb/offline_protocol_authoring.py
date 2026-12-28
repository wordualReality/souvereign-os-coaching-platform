"""Local TEST_ONLY protocol authoring. Not SourceVersion, ProtocolVersion, or review.

Operator capture, draft/revision, change-request feedback, and a static HTML
preview. File-backed workspace only. Not C04/C05, PIAC, O1, publication, or
canonical admission. ADAPT P16 workbench shell and P21 byte-span math.
"""
from __future__ import annotations

import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import tempfile
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Mapping

PACKET = "KDB-LOCAL-PROTOCOL-AUTHORING-01"
PURPOSE = "LOCAL_EDITORIAL_PREPARATION"
REPO_ROOT = Path(__file__).resolve().parents[2]
DEMO_ROOT = REPO_ROOT / "tests" / "kdb" / "demo-artifacts"
FIXTURE_ROOT = REPO_ROOT / "tests" / "kdb" / "fixtures"
MAX_BYTES = 65536
MAX_STEPS = 32
MAX_CLAIMS = 16
MAX_FIELD = 512
SOURCE_ID_RE = re.compile(r"^LOCAL_[A-Z0-9_]{3,48}$")
DRAFT_ID_RE = re.compile(r"^LOCAL-DRAFT-[A-F0-9]{16}$")
TOKEN_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
WORKSPACE_NAME_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
VALIDATION_INCOMPLETE = "LOCAL_DRAFT_UNRESOLVED_REQUIRED"
CANONICAL_LOCATOR = re.compile(r"^bytes:(0|[1-9][0-9]*)-(0|[1-9][0-9]*)$")
PA05_MODULE = "05000000-0000-4000-8000-000000000013"
PA05_TAXONOMY = "05000000-0000-4000-8000-000000000014"
UNKNOWN_MODULE = "UNKNOWN_MODULE_NOT_ADMITTED"
UNKNOWN_TAXONOMY = "UNKNOWN_TAXONOMY_NOT_ADMITTED"
UNSAFE_MARKERS = (
    "<script", "javascript:", "data:text", "<iframe", "onerror=", "onload=",
    "begin private", "aws_secret", "password=", "authorization:",
)
CSP = (
    "default-src 'none'; script-src 'none'; connect-src 'none'; img-src 'none'; "
    "form-action 'none'; style-src 'unsafe-inline'; base-uri 'none'; object-src 'none'; "
    "frame-src 'none'"
)
CSS = """
body{font-family:system-ui,sans-serif;margin:1.5rem;line-height:1.4;color:#111;max-width:52rem}
.banner{font-weight:700;margin:0 0 0.75rem}
.gates{margin:0 0 1.25rem}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #333;padding:0.4rem 0.6rem;text-align:left}
a{color:inherit}
section{margin-top:1.5rem}
h1,h2,h3{font-size:1.1rem}
dt{font-weight:600}
""".strip()
BANNER = "Nicht autorisiert, nur synthetische lokale Vorschau."
GATES = (
    "LOCAL_DRAFT TEST_ONLY SNAPSHOT_UNTRUSTED NOT_ASSIGNED NOT_ADMITTED "
    "NOT_PUBLISHED NON_EXECUTABLE"
)
MARKERS = (
    "LOCAL_DRAFT", "TEST_ONLY", "SNAPSHOT_UNTRUSTED", "NOT_ASSIGNED",
    "NOT_ADMITTED", "NOT_PUBLISHED", "NON_EXECUTABLE",
)


class AuthoringError(ValueError):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _deny(code: str) -> None:
    raise AuthoringError(code)


def canonical_bytes(obj: Any) -> bytes:
    return (json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n").encode("utf-8")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _pairs(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            _deny("DUPLICATE_JSON_KEY")
        out[key] = value
    return out


def _load_json(text: str) -> dict[str, Any]:
    try:
        obj = json.loads(text, object_pairs_hook=_pairs)
    except (ValueError, TypeError, UnicodeDecodeError) as exc:
        raise AuthoringError("MALFORMED_JSON") from exc
    if not isinstance(obj, dict):
        _deny("MALFORMED_JSON")
    return obj


def _text_bound(value: Any, lo: int, hi: int) -> bool:
    return type(value) is str and lo <= len(value) <= hi


def _escape(value: Any) -> str:
    return html.escape(str(value), quote=True)


def _symlink_in_chain(path: Path, root: Path) -> bool:
    current = path
    for _ in range(64):
        try:
            if current.is_symlink():
                return True
        except OSError as exc:
            raise AuthoringError("PATH_ESCAPE_DENIED") from exc
        if current == root:
            return False
        parent = current.parent
        if parent == current:
            return False
        current = parent
    _deny("PATH_ESCAPE_DENIED")
    raise AssertionError("unreachable")


def _assert_real_under(root: Path, path: Path) -> Path:
    if ".." in Path(path).parts:
        _deny("PATH_ESCAPE_DENIED")
    if path.is_symlink() or path.parent.is_symlink():
        _deny("SYMLINK_DENIED")
    if _symlink_in_chain(path, root):
        _deny("SYMLINK_DENIED")
    resolved = path.resolve()
    try:
        resolved.relative_to(root.resolve())
    except ValueError:
        _deny("PATH_ESCAPE_DENIED")
    if _symlink_in_chain(resolved, root.resolve()):
        _deny("SYMLINK_DENIED")
    return resolved


def _bound_leaf(root: Path, path: Path, *, must_exist: bool = False) -> Path:
    bound = _assert_real_under(root, path)
    if bound.is_symlink() or path.is_symlink():
        _deny("SYMLINK_DENIED")
    if must_exist and (not bound.is_file() or bound.is_symlink()):
        _deny("SYMLINK_DENIED")
    if bound.exists() and not bound.is_file() and not bound.is_dir():
        _deny("SYMLINK_DENIED")
    return bound


def _direct_demo_candidate(path: str | Path) -> Path:
    text = str(path)
    if "\x00" in text or text.lower().startswith(("http://", "https://", "file:")):
        _deny("PATH_ESCAPE_DENIED")
    if ".." in Path(text).parts:
        _deny("PATH_ESCAPE_DENIED")
    demo_lex = Path(os.path.abspath(str(DEMO_ROOT)))
    raw = Path(text)
    if raw.is_absolute():
        candidate = Path(os.path.abspath(str(raw)))
    else:
        if str(raw) != raw.name or WORKSPACE_NAME_RE.fullmatch(raw.name) is None:
            _deny("WORKSPACE_NAME_DENIED")
        candidate = demo_lex / raw.name
    try:
        rel = candidate.relative_to(demo_lex)
    except ValueError:
        _deny("WORKSPACE_OUTSIDE_DEMO")
    if len(rel.parts) != 1 or WORKSPACE_NAME_RE.fullmatch(rel.parts[0]) is None:
        _deny("WORKSPACE_NAME_DENIED")
    return candidate


def _safe_repo_file(path: str | Path) -> Path:
    text = str(path)
    lowered = text.lower()
    if lowered.startswith("http://") or lowered.startswith("https://") or lowered.startswith("file:"):
        _deny("NETWORK_PATH_DENIED")
    if "\x00" in text or ".." in Path(text).parts:
        _deny("PATH_ESCAPE_DENIED")
    location = Path(text)
    if not location.is_absolute():
        location = REPO_ROOT / location
    if _symlink_in_chain(location, REPO_ROOT):
        _deny("SYMLINK_DENIED")
    location = location.resolve()
    if not location.is_file():
        _deny("MISSING_INPUT_FILE")
    try:
        location.relative_to(REPO_ROOT)
    except ValueError:
        _deny("PATH_ESCAPE_DENIED")
    if _symlink_in_chain(location, REPO_ROOT):
        _deny("SYMLINK_DENIED")
    return location


def _assert_synthetic_source(location: Path, workspace: Path) -> None:
    fixture = FIXTURE_ROOT.resolve()
    work = workspace.resolve()
    try:
        location.relative_to(fixture)
        return
    except ValueError:
        pass
    try:
        location.relative_to(work)
        return
    except ValueError:
        _deny("UNDECLARED_SYNTHETIC_INPUT")


def _workspace_dir(path: str | Path, *, create: bool = False) -> Path:
    candidate = _direct_demo_candidate(path)
    if DEMO_ROOT.exists() and (DEMO_ROOT.is_symlink() or not DEMO_ROOT.is_dir()):
        _deny("SYMLINK_DENIED")
    if DEMO_ROOT.exists() and _symlink_in_chain(DEMO_ROOT, REPO_ROOT):
        _deny("SYMLINK_DENIED")
    if candidate.is_symlink() or candidate.parent.is_symlink():
        _deny("SYMLINK_DENIED")
    if _symlink_in_chain(candidate, DEMO_ROOT if DEMO_ROOT.exists() else candidate.parent):
        _deny("SYMLINK_DENIED")
    if create:
        if not DEMO_ROOT.exists():
            if DEMO_ROOT.parent.is_symlink():
                _deny("SYMLINK_DENIED")
            DEMO_ROOT.mkdir(parents=True, exist_ok=True)
        if candidate.exists() or candidate.is_symlink():
            _deny("WORKSPACE_EXISTS")
        candidate.mkdir(parents=False, exist_ok=False)
        (candidate / "sources").mkdir()
        (candidate / "drafts").mkdir()
        (candidate / "reports").mkdir()
        (candidate / "lock").write_bytes(b"KDB-LOCAL-PROTOCOL-AUTHORING-01\n")
    elif not candidate.is_dir():
        _deny("MISSING_WORKSPACE")
    resolved = candidate.resolve()
    try:
        resolved.relative_to(Path(os.path.abspath(str(DEMO_ROOT))).resolve())
    except ValueError:
        _deny("WORKSPACE_OUTSIDE_DEMO")
    if not resolved.is_dir() or resolved.is_symlink():
        _deny("SYMLINK_DENIED" if resolved.is_symlink() else "MISSING_WORKSPACE")
    if _symlink_in_chain(resolved, DEMO_ROOT.resolve()):
        _deny("SYMLINK_DENIED")
    for child in ("sources", "drafts", "reports", "lock"):
        if (resolved / child).is_symlink():
            _deny("SYMLINK_DENIED")
    return resolved


@contextmanager
def _locked(workspace: Path):
    flags = os.O_RDWR
    if hasattr(os, "O_NOFOLLOW"):
        flags |= os.O_NOFOLLOW
    fd = os.open(str(workspace / "lock"), flags)
    try:
        import fcntl
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def _exclusive_write(path: Path, data: bytes) -> None:
    if path.is_symlink() or path.parent.is_symlink():
        _deny("SYMLINK_DENIED")
    flags = os.O_CREAT | os.O_EXCL | os.O_WRONLY
    if hasattr(os, "O_NOFOLLOW"):
        flags |= os.O_NOFOLLOW
    fd = os.open(str(path), flags, 0o644)
    try:
        os.write(fd, data)
    finally:
        os.close(fd)


def _atomic_replace(path: Path, data: bytes) -> None:
    if path.is_symlink() or path.parent.is_symlink():
        _deny("SYMLINK_DENIED")
    tmp = path.with_suffix(path.suffix + ".tmp-" + uuid.uuid4().hex[:8])
    if tmp.is_symlink() or tmp.parent.is_symlink():
        _deny("SYMLINK_DENIED")
    flags = os.O_CREAT | os.O_EXCL | os.O_WRONLY
    if hasattr(os, "O_NOFOLLOW"):
        flags |= os.O_NOFOLLOW
    fd = os.open(str(tmp), flags, 0o644)
    try:
        os.write(fd, data)
    finally:
        os.close(fd)
    os.replace(tmp, path)


def _read_json(path: Path) -> dict[str, Any]:
    if path.is_symlink() or not path.is_file():
        _deny("SYMLINK_DENIED")
    return _load_json(path.read_text(encoding="utf-8"))


def _unsafe(text: str) -> bool:
    lowered = text.lower()
    return any(token in lowered for token in UNSAFE_MARKERS)


def _span_records(claims: Any, source_id: str, data: bytes, source_sha: str) -> list[dict[str, Any]]:
    """ADAPT P21 inclusive bytes:first-last → exclusive start/end, overlap/hash checks."""
    if not isinstance(claims, list) or not claims:
        _deny("EMPTY_EVIDENCE")
    if len(claims) > MAX_CLAIMS:
        _deny("TOO_MANY_CLAIMS")
    parsed: list[tuple[int, int, str]] = []
    for claim in claims:
        if not isinstance(claim, dict) or set(claim) - {"locator", "label", "source_id"}:
            _deny("MALFORMED_EVIDENCE_SPAN")
        if claim.get("source_id") not in (None, source_id):
            _deny("WRONG_SOURCE_VERSION_LINK")
        locator = claim.get("locator")
        if not isinstance(locator, str):
            _deny("UNVERIFIED_LOCAL_SPAN_SEMANTICS")
        matched = CANONICAL_LOCATOR.fullmatch(locator)
        if matched is None:
            _deny("UNVERIFIED_LOCAL_SPAN_SEMANTICS")
        first, last = int(matched.group(1)), int(matched.group(2))
        if last < first:
            _deny("INVALID_EVIDENCE_RANGE")
        start, end = first, last + 1
        if start < 0 or start >= end or end > len(data):
            _deny("OUT_OF_RANGE_EVIDENCE_SPAN")
        label = claim.get("label") or "claim"
        if not _text_bound(label, 1, 64) or TOKEN_RE.fullmatch(label) is None:
            _deny("MALFORMED_EVIDENCE_SPAN")
        parsed.append((start, end, label))
    ordered = sorted(parsed, key=lambda item: (item[0], item[1]))
    for index, pair in enumerate(ordered):
        if index and (pair[0], pair[1]) == (ordered[index - 1][0], ordered[index - 1][1]):
            _deny("DUPLICATE_EVIDENCE_SPAN")
        if index and pair[0] < ordered[index - 1][1]:
            _deny("OVERLAPPING_EVIDENCE_SPAN")
    return [
        {
            "ordinal": index + 1,
            "locator": f"bytes:{start}-{end - 1}",
            "label": label,
            "byte_start": start,
            "byte_end_exclusive": end,
            "byte_length": end - start,
            "source_sha256": source_sha,
            "local_slice_proof_sha256": sha256_bytes(
                b"KDB-LOCAL-AUTHORING-SLICE\x00"
                + start.to_bytes(8, "big")
                + end.to_bytes(8, "big")
                + data[start:end]
            ),
            "proof_scope": "LOCAL_SOURCE_SLICE_ONLY",
        }
        for index, (start, end, label) in enumerate(ordered)
    ]


def _module_status(value: Any) -> str:
    if value == UNKNOWN_MODULE:
        return "UNKNOWN_EXPLICIT"
    if value == PA05_MODULE:
        return "LOCAL_FIXTURE_REF_UNVERIFIED"
    _deny("UNKNOWN_REQUIRED_FIELD")
    raise AssertionError("unreachable")


def _taxonomy_status(value: Any) -> str:
    if value == UNKNOWN_TAXONOMY:
        return "UNKNOWN_EXPLICIT"
    if value == PA05_TAXONOMY:
        return "LOCAL_FIXTURE_REF_UNVERIFIED"
    _deny("UNKNOWN_REQUIRED_FIELD")
    raise AssertionError("unreachable")


def _validate_body(body: Mapping[str, Any], source_id: str, data: bytes, source_sha: str) -> dict[str, Any]:
    required = (
        "title", "intended_use", "goal", "steps", "owning_module_ref",
        "taxonomy_version_ref", "safety_uncertainty_note", "claims",
    )
    if set(body) != set(required):
        _deny("DRAFT_FIELDS")
    for key in ("title", "intended_use", "goal", "safety_uncertainty_note"):
        if not _text_bound(body[key], 1, MAX_FIELD) or _unsafe(body[key]):
            _deny("INVALID_FIELD")
    steps = body["steps"]
    if not isinstance(steps, list) or not steps or len(steps) > MAX_STEPS:
        _deny("EMPTY_STEPS")
    if any(not _text_bound(step, 1, MAX_FIELD) or _unsafe(step) for step in steps):
        _deny("INVALID_FIELD")
    module_status = _module_status(body["owning_module_ref"])
    taxonomy_status = _taxonomy_status(body["taxonomy_version_ref"])
    spans = _span_records(body["claims"], source_id, data, source_sha)
    unresolved = [
        "RIGHTS_AND_LICENSE_NOT_ATTESTED",
        "REVIEW_NOT_ASSIGNED",
        "PROMOTION_NOT_ADMITTED",
    ]
    if module_status != "UNKNOWN_EXPLICIT" or taxonomy_status != "UNKNOWN_EXPLICIT":
        unresolved.append("TAXONOMY_UNVERIFIED")
    else:
        unresolved.append("TAXONOMY_UNKNOWN_EXPLICIT")
    content = {
        "title": body["title"],
        "intended_use": body["intended_use"],
        "goal": body["goal"],
        "steps": list(steps),
        "owning_module_ref": body["owning_module_ref"],
        "taxonomy_version_ref": body["taxonomy_version_ref"],
        "safety_uncertainty_note": body["safety_uncertainty_note"],
        "claims": spans,
    }
    return {
        "content": content,
        "content_digest": sha256_bytes(canonical_bytes(content)),
        "module_status": module_status,
        "taxonomy_status": taxonomy_status,
        "unresolved": unresolved,
        "validation_status": VALIDATION_INCOMPLETE,
        "review_preview": "BLOCKED_REVIEW_PREVIEW",
        "promotion": "NOT_ADMITTED",
        "authority": "NOT_ADMITTED",
    }


def _require_source_id(source_id: str) -> str:
    if SOURCE_ID_RE.fullmatch(source_id) is None:
        _deny("FOREIGN_SOURCE_IDENTITY")
    return source_id


def _bind_source_paths(workspace: Path, source_id: str) -> tuple[Path, Path, Path]:
    _require_source_id(source_id)
    sources = workspace / "sources"
    if sources.is_symlink():
        _deny("SYMLINK_DENIED")
    dest = sources / source_id
    if dest.is_symlink():
        _deny("SYMLINK_DENIED")
    _assert_real_under(workspace, sources)
    meta = dest / "meta.json"
    payload = dest / "payload.bin"
    if meta.is_symlink() or payload.is_symlink():
        _deny("SYMLINK_DENIED")
    return dest, meta, payload


def _source_record(workspace: Path, source_id: str) -> dict[str, Any]:
    dest, meta, payload = _bind_source_paths(workspace, source_id)
    if not dest.is_dir() or not meta.is_file() or not payload.is_file():
        _deny("SOURCE_NOT_FOUND")
    _assert_real_under(workspace / "sources", dest)
    record = _read_json(meta)
    data = payload.read_bytes()
    if record.get("source_id") != source_id:
        _deny("SOURCE_IDENTITY_MISMATCH")
    if type(record.get("local_source_revision")) is not int or record["local_source_revision"] < 1:
        _deny("SOURCE_VERSION_MISMATCH")
    if record.get("identity_class") != "LOCAL_DRAFT_SOURCE":
        _deny("SOURCE_SCOPE_MISMATCH")
    if sha256_bytes(data) != record.get("sha256"):
        _deny("SOURCE_HASH_MISMATCH")
    return {**record, "bytes": data}


def _draft_dir(workspace: Path, draft_id: str) -> Path:
    if DRAFT_ID_RE.fullmatch(draft_id) is None:
        _deny("DRAFT_ID_DENIED")
    drafts = workspace / "drafts"
    if drafts.is_symlink():
        _deny("SYMLINK_DENIED")
    path = drafts / draft_id
    if path.is_symlink():
        _deny("SYMLINK_DENIED")
    if not path.is_dir():
        _deny("DRAFT_NOT_FOUND")
    folder = _assert_real_under(drafts, path)
    for name in ("meta.json", "revisions", "feedback"):
        child = folder / name
        if child.is_symlink():
            _deny("SYMLINK_DENIED")
        if name == "meta.json":
            if child.exists() and not child.is_file():
                _deny("SYMLINK_DENIED")
        elif child.exists() and not child.is_dir():
            _deny("SYMLINK_DENIED")
        _assert_real_under(folder, child)
    return folder


def _revision_path(draft: Path, revision: int) -> Path:
    if type(revision) is not int or revision < 1:
        _deny("REVISION_DENIED")
    revisions = draft / "revisions"
    if revisions.is_symlink() or not revisions.is_dir():
        _deny("SYMLINK_DENIED")
    leaf = revisions / f"{revision}.json"
    if leaf.is_symlink():
        _deny("SYMLINK_DENIED")
    return _bound_leaf(draft, leaf)


def _feedback_path(draft: Path, name: str) -> Path:
    feed = draft / "feedback"
    if feed.is_symlink() or (feed.exists() and not feed.is_dir()):
        _deny("SYMLINK_DENIED")
    leaf = feed / name
    if leaf.is_symlink():
        _deny("SYMLINK_DENIED")
    return _bound_leaf(draft, leaf)


def capture_source(
    workspace: str | Path,
    source_path: str | Path,
    source_id: str,
    attribution: str,
    *,
    create_workspace: bool = False,
) -> dict[str, Any]:
    _require_source_id(source_id)
    if not _text_bound(attribution, 1, 128) or _unsafe(attribution):
        _deny("INVALID_FIELD")
    root = _workspace_dir(workspace, create=create_workspace)
    location = _safe_repo_file(source_path)
    _assert_synthetic_source(location, root)
    size = location.stat().st_size
    if size == 0 or size > MAX_BYTES:
        _deny("INPUT_TOO_LARGE" if size > MAX_BYTES else "EMPTY_INPUT")
    data = location.read_bytes()
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise AuthoringError("INVALID_UNICODE") from exc
    if _unsafe(text):
        _deny("UNSAFE_CONTENT")
    digest = sha256_bytes(data)
    relative = str(location.relative_to(REPO_ROOT))
    record = {
        "packet": PACKET,
        "purpose": PURPOSE,
        "source_id": source_id,
        "local_source_revision": 1,
        "relative_path": relative,
        "sha256": digest,
        "byte_length": len(data),
        "attribution": attribution,
        "rights_assertion": "ASSERTED_UNVERIFIED",
        "rights_verification": "NOT_VERIFIED",
        "identity_class": "LOCAL_DRAFT_SOURCE",
        "canonical_source_version": "NOT_A_SOURCE_VERSION",
        "markers": list(MARKERS),
    }
    with _locked(root):
        dest, meta, payload = _bind_source_paths(root, source_id)
        if dest.exists():
            if not meta.is_file() or not payload.is_file():
                _deny("SOURCE_PAYLOAD_MISSING")
            prior = _read_json(meta)
            stored = payload.read_bytes()
            stored_digest = sha256_bytes(stored)
            if stored_digest != prior.get("sha256"):
                _deny("SOURCE_HASH_MISMATCH")
            if prior.get("source_id") != source_id:
                _deny("SOURCE_IDENTITY_MISMATCH")
            if type(prior.get("local_source_revision")) is not int or prior["local_source_revision"] < 1:
                _deny("SOURCE_VERSION_MISMATCH")
            if prior.get("identity_class") != "LOCAL_DRAFT_SOURCE":
                _deny("SOURCE_SCOPE_MISMATCH")
            if prior.get("sha256") != digest:
                _deny("SOURCE_CONFLICT")
            if prior.get("attribution") != attribution or prior.get("relative_path") != relative:
                _deny("PROVENANCE_CONFLICT")
            replay = dict(prior)
            replay["status"] = "EXACT_REPLAY"
            replay["decision"] = "HOLD"
            return replay
        dest.mkdir()
        _exclusive_write(payload, data)
        _exclusive_write(meta, canonical_bytes(record))
    record["status"] = "CAPTURED"
    record["decision"] = "HOLD"
    return record


def create_draft(workspace: str | Path, source_id: str, body: Mapping[str, Any]) -> dict[str, Any]:
    _require_source_id(source_id)
    root = _workspace_dir(workspace)
    with _locked(root):
        source = _source_record(root, source_id)
        validated = _validate_body(body, source_id, source["bytes"], source["sha256"])
        draft_id = "LOCAL-DRAFT-" + uuid.uuid4().hex[:16].upper()
        folder = root / "drafts" / draft_id
        folder.mkdir()
        (folder / "revisions").mkdir()
        (folder / "feedback").mkdir()
        revision = {
            "packet": PACKET,
            "draft_id": draft_id,
            "revision": 1,
            "parent_revision": None,
            "source_id": source_id,
            "source_sha256": source["sha256"],
            "source_local_revision": source["local_source_revision"],
            **validated,
            "markers": list(MARKERS),
            "canonical_protocol_version": "NOT_A_PROTOCOL_VERSION",
        }
        _exclusive_write(_revision_path(folder, 1), canonical_bytes(revision))
        meta = {
            "draft_id": draft_id,
            "source_id": source_id,
            "head_revision": 1,
            "packet": PACKET,
        }
        _exclusive_write(_bound_leaf(folder, folder / "meta.json"), canonical_bytes(meta))
        return _public_revision(revision, head=1)


def edit_draft(
    workspace: str | Path,
    draft_id: str,
    expected_parent: Any,
    body: Mapping[str, Any],
) -> dict[str, Any]:
    if type(expected_parent) is not int or expected_parent < 1:
        _deny("STALE_PARENT")
    root = _workspace_dir(workspace)
    with _locked(root):
        folder = _draft_dir(root, draft_id)
        meta = _read_json(_bound_leaf(folder, folder / "meta.json", must_exist=True))
        head = meta["head_revision"]
        if expected_parent != head:
            _deny("STALE_PARENT")
        prior = _read_json(_revision_path(folder, head))
        source = _source_record(root, prior["source_id"])
        if source["sha256"] != prior.get("source_sha256"):
            _deny("SOURCE_HASH_MISMATCH")
        if source["local_source_revision"] != prior.get("source_local_revision"):
            _deny("SOURCE_VERSION_MISMATCH")
        if sha256_bytes(canonical_bytes(prior["content"])) != prior.get("content_digest"):
            _deny("CONTENT_DIGEST_MISMATCH")
        validated = _validate_body(body, prior["source_id"], source["bytes"], source["sha256"])
        nxt = head + 1
        revision = {
            "packet": PACKET,
            "draft_id": draft_id,
            "revision": nxt,
            "parent_revision": head,
            "source_id": prior["source_id"],
            "source_sha256": source["sha256"],
            "source_local_revision": source["local_source_revision"],
            **validated,
            "markers": list(MARKERS),
            "canonical_protocol_version": "NOT_A_PROTOCOL_VERSION",
        }
        _exclusive_write(_revision_path(folder, nxt), canonical_bytes(revision))
        meta["head_revision"] = nxt
        _atomic_replace(_bound_leaf(folder, folder / "meta.json", must_exist=True), canonical_bytes(meta))
        return _public_revision(revision, head=nxt)


def add_feedback(workspace: str | Path, draft_id: str, revision: Any, request: str) -> dict[str, Any]:
    if type(revision) is not int or revision < 1:
        _deny("FEEDBACK_REVISION_MISMATCH")
    if not _text_bound(request, 8, MAX_FIELD) or _unsafe(request):
        _deny("INVALID_FIELD")
    root = _workspace_dir(workspace)
    with _locked(root):
        folder = _draft_dir(root, draft_id)
        path = _revision_path(folder, revision)
        if not path.is_file():
            _deny("FEEDBACK_REVISION_MISMATCH")
        bound = _read_json(path)
        if bound["revision"] != revision:
            _deny("FEEDBACK_REVISION_MISMATCH")
        feedback_id = "LOCAL-FB-" + uuid.uuid4().hex[:12].upper()
        record = {
            "packet": PACKET,
            "feedback_id": feedback_id,
            "draft_id": draft_id,
            "bound_revision": revision,
            "kind": "LOCAL_CHANGE_REQUEST",
            "request": request,
            "applied": False,
            "review_authority": "NOT_ASSIGNED",
            "markers": list(MARKERS),
        }
        _exclusive_write(_feedback_path(folder, f"{feedback_id}.json"), canonical_bytes(record))
        record["status"] = "RECORDED"
        record["decision"] = "HOLD"
        return record


def _feedback_for(folder: Path, revision: int) -> list[dict[str, Any]]:
    items = []
    feed = folder / "feedback"
    if feed.is_symlink():
        _deny("SYMLINK_DENIED")
    if not feed.is_dir():
        return items
    _assert_real_under(folder, feed)
    for path in sorted(feed.glob("LOCAL-FB-*.json")):
        if path.is_symlink() or not path.is_file():
            _deny("SYMLINK_DENIED")
        item = _read_json(_bound_leaf(feed, path, must_exist=True))
        if item.get("bound_revision") == revision:
            items.append(item)
    return items


def _public_revision(revision: Mapping[str, Any], *, head: int) -> dict[str, Any]:
    return {
        "packet": PACKET,
        "status": "LOCAL_DRAFT",
        "decision": "HOLD",
        "draft_id": revision["draft_id"],
        "revision": revision["revision"],
        "parent_revision": revision["parent_revision"],
        "head_revision": head,
        "source_id": revision["source_id"],
        "source_sha256": revision["source_sha256"],
        "content_digest": revision["content_digest"],
        "title": revision["content"]["title"],
        "steps": list(revision["content"]["steps"]),
        "validation_status": VALIDATION_INCOMPLETE,
        "module_status": revision["module_status"],
        "taxonomy_status": revision["taxonomy_status"],
        "review_preview": revision["review_preview"],
        "promotion": "NOT_ADMITTED",
        "authority": "NOT_ADMITTED",
        "unresolved": list(revision["unresolved"]),
        "markers": list(MARKERS),
        "runtime_authorizing": False,
        "access_decision": "NOT_AN_ACCESS_DECISION",
    }


def load_revision(workspace: str | Path, draft_id: str, revision: Any | None = None) -> dict[str, Any]:
    root = _workspace_dir(workspace)
    folder = _draft_dir(root, draft_id)
    meta = _read_json(_bound_leaf(folder, folder / "meta.json", must_exist=True))
    rev = meta["head_revision"] if revision is None else revision
    if type(rev) is not int or rev < 1:
        _deny("REVISION_DENIED")
    record = _read_json(_revision_path(folder, rev))
    if sha256_bytes(canonical_bytes(record["content"])) != record.get("content_digest"):
        _deny("CONTENT_DIGEST_MISMATCH")
    source = _source_record(root, record["source_id"])
    if source["sha256"] != record.get("source_sha256"):
        _deny("SOURCE_HASH_MISMATCH")
    if source["local_source_revision"] != record.get("source_local_revision"):
        _deny("SOURCE_VERSION_MISMATCH")
    public = _public_revision(record, head=meta["head_revision"])
    public["content"] = record["content"]
    public["feedback"] = _feedback_for(folder, rev)
    revisions = folder / "revisions"
    if revisions.is_symlink() or not revisions.is_dir():
        _deny("SYMLINK_DENIED")
    _assert_real_under(folder, revisions)
    history = []
    for path in sorted(revisions.glob("*.json"), key=lambda item: int(item.stem)):
        if path.is_symlink() or not path.is_file():
            _deny("SYMLINK_DENIED")
        bound = _read_json(_bound_leaf(revisions, path, must_exist=True))
        history.append(
            {
                "revision": int(path.stem),
                "content_digest": bound["content_digest"],
                "parent_revision": bound["parent_revision"],
            }
        )
    public["history"] = history
    return public


def render_html(report: Mapping[str, Any]) -> str:
    content = report["content"]
    rows = []
    for index, step in enumerate(content["steps"], start=1):
        rows.append(f"<tr><th scope=\"row\">{index}</th><td>{_escape(step)}</td></tr>\n")
    claims = []
    for claim in content["claims"]:
        claims.append(
            "<tr>"
            f"<td>{_escape(claim['locator'])}</td>"
            f"<td>{_escape(claim['label'])}</td>"
            f"<td>{claim['byte_start']}</td>"
            f"<td>{claim['byte_end_exclusive']}</td>"
            f"<td>{_escape(claim['local_slice_proof_sha256'])}</td>"
            "</tr>\n"
        )
    history = []
    for item in report.get("history") or []:
        history.append(
            "<tr>"
            f"<td>{item['revision']}</td>"
            f"<td>{_escape(item.get('parent_revision'))}</td>"
            f"<td>{_escape(item['content_digest'])}</td>"
            "</tr>\n"
        )
    feedback_rows = []
    for item in report.get("feedback") or []:
        feedback_rows.append(
            "<tr>"
            f"<td>{_escape(item['feedback_id'])}</td>"
            f"<td>{item['bound_revision']}</td>"
            f"<td>{_escape(item['kind'])}</td>"
            f"<td>{_escape(item['request'])}</td>"
            "</tr>\n"
        )
    if not feedback_rows:
        feedback_rows.append("<tr><td colspan=\"4\">Keine lokale Änderungsanforderung.</td></tr>\n")
    next_action = (
        "python3 services/kdb/offline_protocol_authoring_cli.py feedback "
        f"--workspace <demo-artifacts-workspace> --draft-id {report['draft_id']} "
        f"--revision {report['revision']} --request \"…\""
    )
    body = (
        "<h1>KDB Local Protocol Authoring. Synthetische Vorschau</h1>\n"
        f"<p>draft_id {_escape(report['draft_id'])} revision {_escape(report['revision'])}</p>\n"
        "<p>Lokale Revisions-IDs sind keine SourceVersion- oder ProtocolVersion-IDs.</p>\n"
        '<nav aria-label="Status">\n'
        "<h2>Status</h2>\n"
        "<dl>\n"
        f"<div><dt>validation_status</dt><dd>{_escape(report['validation_status'])}</dd></div>\n"
        f"<div><dt>module_status</dt><dd>{_escape(report.get('module_status'))}</dd></div>\n"
        f"<div><dt>taxonomy_status</dt><dd>{_escape(report.get('taxonomy_status'))}</dd></div>\n"
        f"<div><dt>review_preview</dt><dd>{_escape(report['review_preview'])}</dd></div>\n"
        f"<div><dt>promotion</dt><dd>NOT_ADMITTED</dd></div>\n"
        f"<div><dt>source_id</dt><dd>{_escape(report['source_id'])}</dd></div>\n"
        f"<div><dt>source_sha256</dt><dd>{_escape(report['source_sha256'])}</dd></div>\n"
        f"<div><dt>content_digest</dt><dd>{_escape(report['content_digest'])}</dd></div>\n"
        f"<div><dt>unresolved</dt><dd>{_escape(' '.join(report['unresolved']))}</dd></div>\n"
        "</dl>\n"
        "</nav>\n"
        "<section id=\"protocol\" tabindex=\"-1\">\n"
        "<h2>Protokollentwurf</h2>\n"
        f"<p>title {_escape(content['title'])}</p>\n"
        f"<p>intended_use {_escape(content['intended_use'])}</p>\n"
        f"<p>goal {_escape(content['goal'])}</p>\n"
        f"<p>owning_module_ref {_escape(content['owning_module_ref'])}</p>\n"
        f"<p>taxonomy_version_ref {_escape(content['taxonomy_version_ref'])}</p>\n"
        f"<p>safety {_escape(content['safety_uncertainty_note'])}</p>\n"
        "<table>\n<thead><tr><th scope=\"col\">step</th><th scope=\"col\">action</th></tr></thead>\n"
        "<tbody>\n" + "".join(rows) + "</tbody>\n</table>\n"
        "</section>\n"
        "<section id=\"spans\" tabindex=\"-1\">\n"
        "<h2>Claim-to-source byte spans</h2>\n"
        "<table>\n<thead><tr><th>locator</th><th>label</th><th>start</th><th>end exclusive</th><th>slice digest</th></tr></thead>\n"
        "<tbody>\n" + "".join(claims) + "</tbody>\n</table>\n"
        "</section>\n"
        "<section id=\"history\" tabindex=\"-1\">\n"
        "<h2>Revision history</h2>\n"
        "<table>\n<thead><tr><th>revision</th><th>parent</th><th>content_digest</th></tr></thead>\n"
        "<tbody>\n" + "".join(history) + "</tbody>\n</table>\n"
        "</section>\n"
        "<section id=\"feedback\" tabindex=\"-1\">\n"
        "<h2>Local change requests</h2>\n"
        "<table>\n<thead><tr><th>feedback_id</th><th>bound_revision</th><th>kind</th><th>request</th></tr></thead>\n"
        "<tbody>\n" + "".join(feedback_rows) + "</tbody>\n</table>\n"
        "</section>\n"
        "<section id=\"next\" tabindex=\"-1\">\n"
        "<h2>Next CLI action</h2>\n"
        f"<p>{_escape(next_action)}</p>\n"
        "</section>\n"
    )
    page = (
        "<!DOCTYPE html>\n"
        '<html lang="de">\n'
        "<head>\n"
        '<meta charset="utf-8">\n'
        f'<meta http-equiv="Content-Security-Policy" content="{CSP}">\n'
        "<title>KDB Local Protocol Authoring. Synthetische Vorschau</title>\n"
        f"<style>\n{CSS}\n</style>\n"
        "</head>\n"
        "<body>\n"
        "<main>\n"
        f'<p class="banner">{_escape(BANNER)}</p>\n'
        f'<p class="gates">{_escape(GATES)}</p>\n'
        f"{body}"
        "</main>\n"
        "</body>\n"
        "</html>\n"
    )
    lowered = page.lower()
    if "<script" in lowered or "javascript:" in lowered or str(REPO_ROOT) in page:
        _deny("PREVIEW_LEAK")
    return page


def write_report(workspace: str | Path, draft_id: str, revision: Any | None, output: str | Path) -> dict[str, Any]:
    report = load_revision(workspace, draft_id, revision)
    page = render_html(report)
    root = _workspace_dir(workspace)
    name = Path(str(output)).name
    if not re.fullmatch(r"^[A-Za-z0-9._-]{1,64}\.html$", name):
        _deny("OUTPUT_NAME_DENIED")
    reports = root / "reports"
    if reports.is_symlink():
        _deny("SYMLINK_DENIED")
    dest = _assert_real_under(reports, reports / name)
    _exclusive_write(dest, page.encode("utf-8"))
    receipt = {
        "packet": PACKET,
        "status": "RENDERED",
        "decision": "HOLD",
        "draft_id": draft_id,
        "revision": report["revision"],
        "report_name": name,
        "html_sha256": sha256_bytes(page.encode("utf-8")),
        "markers": list(MARKERS),
        "promotion": "NOT_ADMITTED",
    }
    return receipt


def _browser() -> str | None:
    candidates = (
        shutil.which("google-chrome"),
        shutil.which("google-chrome-stable"),
        shutil.which("chromium"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    )
    for item in candidates:
        if item and Path(item).is_file():
            return item
    return None


def browser_smoke_html(path: str | Path, screenshot: str | Path | None = None) -> dict[str, Any]:
    location = Path(path)
    if location.is_symlink() or not location.is_file():
        _deny("BROWSER_SMOKE_NOT_VERIFIED")
    browser = _browser()
    if browser is None:
        return {
            "packet": PACKET,
            "browser_smoke": "NOT_RUN",
            "reason": "BROWSER_UNAVAILABLE",
            "final_authority": "NOT_ADMITTED",
        }
    with tempfile.TemporaryDirectory(prefix="kdb-authoring-smoke-") as raw:
        profile = Path(raw) / "profile"
        cmd = [
            browser, "--headless=new", "--disable-gpu",
            "--disable-background-networking", "--disable-sync", "--metrics-recording-only",
            f"--user-data-dir={profile}", "--dump-dom", location.resolve().as_uri(),
        ]
        proc = subprocess.run(cmd, text=True, capture_output=True, timeout=30, check=False)
        if proc.returncode != 0 or not proc.stdout:
            return {
                "packet": PACKET,
                "browser_smoke": "NOT_RUN",
                "reason": "BROWSER_SMOKE_NOT_VERIFIED",
                "final_authority": "NOT_ADMITTED",
            }
        shot = None
        if screenshot is not None:
            dest = Path(screenshot)
            shot_cmd = [
                browser, "--headless=new", "--disable-gpu",
                "--disable-background-networking", "--disable-sync", "--metrics-recording-only",
                f"--user-data-dir={Path(raw) / 'shot'}",
                f"--screenshot={dest}",
                "--window-size=1280,800",
                location.resolve().as_uri(),
            ]
            shot_proc = subprocess.run(shot_cmd, capture_output=True, timeout=30, check=False)
            if shot_proc.returncode == 0 and dest.is_file():
                shot = str(dest)
        dom = proc.stdout
        if (
            BANNER not in dom
            or "NOT_ADMITTED" not in dom
            or "LOCAL_DRAFT" not in dom
            or VALIDATION_INCOMPLETE not in dom
            or "BLOCKED_REVIEW_PREVIEW" not in dom
        ):
            _deny("BROWSER_SMOKE_NOT_VERIFIED")
        if "<script" in dom.lower():
            _deny("PREVIEW_LEAK")
        return {
            "packet": PACKET,
            "browser_smoke": "PASS",
            "network_dependency": "NONE",
            "screenshot": shot,
            "final_authority": "NOT_ADMITTED",
        }


def deny_receipt(code: str) -> dict[str, Any]:
    return {
        "packet": PACKET,
        "status": "DENIED",
        "decision": "DENY",
        "reason": code,
        "promotion": "NOT_ADMITTED",
        "authority": "NOT_ADMITTED",
        "runtime_authorizing": False,
        "access_decision": "NOT_AN_ACCESS_DECISION",
        "markers": list(MARKERS),
    }
