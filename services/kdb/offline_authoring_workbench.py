"""Local Knowledge Studio adapter. Loopback HTML forms over existing R2 core.

TEST_ONLY / NOT_ADMITTED. Not SourceVersion, ProtocolVersion, review authority,
or publication. Loopback 127.0.0.1 only. No scripts. Mutations are POST with
an ephemeral nonce. Static write_report CSP stays form-action none.
"""
from __future__ import annotations

import argparse
import base64
import difflib
import html
import http.client
import json
import os
import re
import secrets
import select
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote_plus, urlencode, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
from offline_protocol_authoring import (  # noqa: E402
    AuthoringError,
    CANONICAL_LOCATOR,
    DEMO_ROOT,
    DRAFT_ID_RE,
    MAX_BYTES,
    PA05_MODULE,
    PA05_TAXONOMY,
    REPO_ROOT,
    SOURCE_ID_RE,
    UNKNOWN_MODULE,
    UNKNOWN_TAXONOMY,
    VALIDATION_INCOMPLETE,
    WORKSPACE_NAME_RE,
    _source_record,
    _span_records,
    _workspace_dir,
    add_feedback,
    canonical_bytes,
    capture_source,
    create_draft,
    edit_draft,
    load_revision,
    sha256_bytes,
    write_report,
)

PACKET = "KDB-LOCAL-KNOWLEDGE-STUDIO-01"
PINNED_FIXTURE = "tests/kdb/fixtures/local_authoring_01_source.txt"
PINNED_SOURCE_ID = "LOCAL_AUTHORING_01"
PINNED_SHA = "00943cc77a4e273b03ec210ad0ffe49889ab20dc7aae9fc4b8b3e2e018eeee78"
CLAIM_KEYS = frozenset(f"{prefix}{index}" for index in range(1, 17) for prefix in ("loc", "lab"))
ALLOWED_POST = {
    "/capture": frozenset({"nonce"}),
    "/create": frozenset({
        "nonce", "source_id", "title", "intended_use", "goal", "steps",
        "owning_module_ref", "taxonomy_version_ref", "safety",
    }) | CLAIM_KEYS,
    "/edit": frozenset({
        "nonce", "source_id", "draft_id", "expected_parent", "title", "intended_use",
        "goal", "steps", "owning_module_ref", "taxonomy_version_ref", "safety",
    }) | CLAIM_KEYS,
    "/feedback": frozenset({"nonce", "draft_id", "revision", "request"}),
    "/report": frozenset({"nonce", "draft_id", "revision"}),
}
ATTRIBUTION = "synthetic-operator"
STUDIO_WS_RE = re.compile(r"^local-authoring-studio-[A-Za-z0-9]{4,32}$")
MAX_POST = 32768
EVIDENZ_QUERY_MAX = 2048
EVIDENZ_FIELD_MAX = 8
EVIDENZ_REV_RE = re.compile(r"^[1-9][0-9]{0,8}$")
EVIDENZ_ORDINAL_RE = re.compile(r"^[1-9][0-9]{0,2}$")
SUCHE_QUERY_MAX = 512
SUCHE_FIELD_MAX = 8
SUCHE_Q_MAX = 64
SUCHE_RESULT_LIMIT = 48
SUCHE_SCAN_LIMIT = 200
SUCHE_HISTORY_LIMIT = 64
SUCHE_ART = frozenset({"alle", "quelle", "entwurf", "claim"})
PIN_PD01_PROTOCOL = "0d010000-0000-4000-8000-000000000009"
PIN_PD01_VERSION = "0d010000-0000-4000-8000-000000000010"
PIN_PA05_PROTOCOL = "05000000-0000-4000-8000-000000000009"
PIN_PA05_VERSION = "05000000-0000-4000-8000-000000000010"
VARIANT_SIDECAR_DIR = "variant-definitions"
PIN_VARIANT_NEUTRAL_STEPS = (
    "Drop the shoulders",
    "Inhale for four seconds",
    "Exhale for six seconds",
)
PIN_VARIANT_NEUTRAL_MAPPING = {
    "mandatory": list(PIN_VARIANT_NEUTRAL_STEPS),
    "tiers": {
        "STANDARD": list(PIN_VARIANT_NEUTRAL_STEPS),
        "MINIMAL": list(PIN_VARIANT_NEUTRAL_STEPS),
    },
}
PIN_VARIANT_NEUTRAL_DIGEST = sha256_bytes(canonical_bytes(PIN_VARIANT_NEUTRAL_MAPPING))
SUCHE_TOKEN_RE = re.compile(r"[0-9A-Za-zÀ-ÖØ-öø-ÿ]+", re.UNICODE)
BANNER = "Nicht autorisiert, nur synthetische lokale Vorschau."
GATES = (
    "LOCAL_DRAFT TEST_ONLY SNAPSHOT_UNTRUSTED NOT_ASSIGNED NOT_ADMITTED "
    "NOT_PUBLISHED NON_EXECUTABLE"
)
CSP = (
    "default-src 'none'; script-src 'none'; connect-src 'none'; img-src 'none'; "
    "form-action 'self'; style-src 'unsafe-inline'; base-uri 'none'; "
    "object-src 'none'; frame-src 'none'"
)
CSS = """
:root{--paper:#f3f6f6;--ink:#142d37;--frame:#395b64;--line:#d7e0e1;--mint:#e7f6f2;--night:#092635}
*{box-sizing:border-box}
html,body{margin:0;max-width:100%}
body{font:16px/1.45 system-ui,sans-serif;background:var(--paper);color:var(--ink);overflow-wrap:anywhere;word-break:break-word}
a,button,input,select,textarea{font:inherit;color:inherit}
a:focus,button:focus,input:focus,select:focus,textarea:focus{
  outline:2px solid var(--frame);outline-offset:2px}
header{background:var(--night);color:var(--paper);padding:.75rem 1rem;max-width:100%}
.banner,.gates{overflow-wrap:anywhere;white-space:normal;max-width:100%}
.banner{font-weight:700;margin:0}
.gates{margin:.25rem 0 0;font-size:.85rem}
.shell{display:grid;grid-template-columns:minmax(0,13rem) minmax(0,1fr) minmax(0,15rem);min-height:100vh}
.sidebar,.main-col,aside{min-width:0}
.sidebar{background:var(--mint);padding:1rem;border-right:1px solid var(--line)}
.nav-links{display:flex;flex-direction:column;gap:.25rem}
.sidebar a{display:block;padding:.4rem .5rem;border-radius:12px;text-decoration:none}
.sidebar a[aria-current="page"]{background:var(--paper);font-weight:600}
main,aside{padding:1rem}
aside{border-left:1px solid var(--line);background:#fff}
h1,h2,h3{font-size:1.05rem;margin:0 0 .75rem}
label{display:block;margin:.6rem 0 .2rem;font-weight:600}
input,textarea,select,button{border:1px solid var(--frame);border-radius:12px;padding:.4rem .55rem;background:#fff;max-width:100%;width:100%}
button,input[type=submit]{background:var(--ink);color:var(--paper);cursor:pointer;width:auto}
.actions{display:flex;flex-wrap:wrap;gap:.5rem;margin:.75rem 0}
.table-wrap{max-width:100%;overflow-x:auto}
table{border-collapse:collapse;width:100%;table-layout:fixed}
th,td{border:1px solid var(--line);padding:.35rem .5rem;text-align:left;overflow-wrap:anywhere}
.cards{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.5rem}
.cards li{border:1px solid var(--line);border-radius:12px;padding:.5rem .65rem;background:#fff}
.empty,.error{padding:.75rem;border-radius:12px;border:1px solid var(--line)}
.error{border-color:#8a2a2a}
details{margin:.4rem 0}
details p{margin:.35rem 0 0}
del{background:#f8d0d0;text-decoration:line-through}
ins{background:#d4f0e4;text-decoration:none}
.prov{width:100%;min-width:0}
svg{width:100%;max-width:100%;height:auto;display:block}
.evidence{display:grid;grid-template-columns:minmax(0,13rem) minmax(0,1fr) minmax(0,15rem);gap:.75rem;align-items:start}
.excerpt{margin:0;padding:.75rem;background:var(--mint);border:1px solid var(--line);border-radius:12px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.92rem;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.claims a{display:block;padding:.45rem .35rem;min-height:2.75rem}
.claims a[aria-current="page"]{background:var(--paper);font-weight:600}
.bytehex{font-family:ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere;word-break:break-word}
.search-form{display:flex;flex-wrap:wrap;gap:.5rem;align-items:end;margin:0 0 .75rem}
.search-form label{margin:0}
.search-form .field{flex:1 1 10rem;min-width:0}
.search-form .field-art{flex:0 1 9rem}
.search-form input[type=submit]{flex:0 0 auto}
.results{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.5rem}
.results li{border:1px solid var(--line);border-radius:12px;padding:.55rem .7rem;background:#fff;max-width:100%}
.results .kind{font-weight:700;font-size:.85rem;color:var(--frame)}
.results .meta{font-size:.9rem;margin:.2rem 0}
.results .actions{margin:.35rem 0 0}
.scope{display:inline-block;margin:.15rem .35rem .15rem 0;padding:.1rem .4rem;border-radius:8px;background:var(--mint);border:1px solid var(--line);font-size:.8rem}
.state-unverified,.state-blocked{display:inline-block;margin:.15rem .35rem .15rem 0;padding:.1rem .4rem;border-radius:8px;border:1px solid var(--line);font-size:.8rem}
.state-unverified{background:#fff8e8}
.state-blocked{background:#f8e8e8}
.variants{list-style:none;margin:.75rem 0 0;padding:0;display:flex;flex-direction:column;gap:.5rem}
.variants li{border:1px solid var(--line);border-radius:12px;padding:.55rem .7rem;background:#fff;max-width:100%;overflow-wrap:anywhere}
.variants ol{margin:.35rem 0 0;padding-left:1.25rem}
.variants .kind{font-weight:700;font-size:.85rem;color:var(--frame)}
@media (min-width:900px){.variants{flex-direction:row;align-items:stretch}.variants li{flex:1;min-width:0}}
@media (max-width:720px){
  .shell,.evidence{grid-template-columns:minmax(0,1fr)}
  .sidebar,aside,main{border:0;border-bottom:1px solid var(--line)}
  .nav-links{flex-direction:row;flex-wrap:wrap}
  .sidebar a{display:inline-block}
}
""".strip()


def _esc(value: Any) -> str:
    return html.escape("" if value is None else str(value), quote=True)


def _diag(label: str, value: Any) -> str:
    text = "" if value is None else str(value)
    if len(text) <= 16:
        return f"<p>{_esc(label)} {_esc(text)}</p>"
    return (
        f"<details><summary>{_esc(label)} {_esc(text[:12])}…</summary>"
        f"<p>{_esc(text)}</p></details>"
    )


def _workspace_ok(name: str) -> str:
    if STUDIO_WS_RE.fullmatch(name) is None or WORKSPACE_NAME_RE.fullmatch(name) is None:
        raise AuthoringError("WORKSPACE_NAME_DENIED")
    return name


def _present(name: str) -> bool:
    try:
        _workspace_dir(name)
        return True
    except AuthoringError as exc:
        if exc.code == "MISSING_WORKSPACE":
            return False
        raise


def _public_source(record: dict[str, Any]) -> dict[str, Any]:
    return {
        "source_id": record["source_id"],
        "sha256": record["sha256"],
        "byte_length": record["byte_length"],
        "attribution": record["attribution"],
        "rights_verification": record["rights_verification"],
        "local_source_revision": record["local_source_revision"],
        "relative_path": record["relative_path"],
        "status": record.get("status", "CAPTURED"),
    }


def list_sources(workspace: str) -> list[dict[str, Any]]:
    if not _present(workspace):
        return []
    root = _workspace_dir(workspace)
    folder = root / "sources"
    if not folder.is_dir() or folder.is_symlink():
        return []
    items = []
    for child in sorted(folder.iterdir()):
        if child.is_symlink() or not child.is_dir():
            continue
        if SOURCE_ID_RE.fullmatch(child.name) is None:
            continue
        items.append(_public_source(_source_record(root, child.name)))
    return items


def list_drafts(workspace: str) -> list[dict[str, Any]]:
    if not _present(workspace):
        return []
    root = _workspace_dir(workspace)
    folder = root / "drafts"
    if not folder.is_dir() or folder.is_symlink():
        return []
    items = []
    for child in sorted(folder.iterdir()):
        if child.is_symlink() or not child.is_dir():
            continue
        if DRAFT_ID_RE.fullmatch(child.name) is None:
            continue
        items.append(load_revision(workspace, child.name))
    return items


def filter_records(items: list[dict[str, Any]], query: str) -> list[dict[str, Any]]:
    needle = query.strip().lower()
    if not needle:
        return items
    found = []
    for item in items:
        blob = " ".join(str(item.get(key) or "") for key in (
            "source_id", "draft_id", "title", "sha256", "validation_status",
        )).lower()
        if needle in blob:
            found.append(item)
    return found


def _suche_tokens(text: str) -> list[str]:
    return [match.group(0).casefold() for match in SUCHE_TOKEN_RE.finditer(text or "")]


def _suche_match(blob: str, tokens: list[str]) -> bool:
    if not tokens:
        return False
    folded = (blob or "").casefold()
    return all(token in folded for token in tokens)


def _parse_suche_query(raw: str) -> dict[str, list[str]]:
    if len(raw) > SUCHE_QUERY_MAX or raw.count("&") >= SUCHE_FIELD_MAX:
        raise AuthoringError("SEARCH_SELECTOR_DENIED")
    return parse_qs(raw, keep_blank_values=True)


def _suche_href(q: str, art: str) -> str:
    return "/suche?" + urlencode({"q": q, "art": art})


def _suche_empty_pack(state: str, q: str, art: str) -> dict[str, Any]:
    return {
        "state": state,
        "q": q,
        "art": art,
        "results": [],
        "scanned": 0,
        "skipped": 0,
        "limited": False,
        "scan_exhausted": False,
        "incomplete": False,
    }


# Optional FS-boundary hook for focused scan-bound regressions (folder, name).
_SUCHE_ENTRY_HOOK: Any = None


def _suche_assert_contained(root: Path, path: Path) -> Path:
    """Search-only containment preflight. No core helper change."""
    if path.is_symlink() or root.is_symlink():
        raise AuthoringError("SYMLINK_DENIED")
    try:
        root_res = root.resolve()
        path_res = path.resolve()
        path_res.relative_to(root_res)
    except (OSError, ValueError):
        raise AuthoringError("PATH_ESCAPE_DENIED") from None
    if path.is_symlink():
        raise AuthoringError("SYMLINK_DENIED")
    return path_res


def _suche_read_bounded_json(root: Path, path: Path) -> dict[str, Any]:
    """Bounded JSON read with symlink/containment/size checks before parse."""
    bound = _suche_assert_contained(root, path)
    if not bound.is_file() or bound.is_symlink():
        raise AuthoringError("SYMLINK_DENIED")
    size = bound.stat().st_size
    if size <= 0:
        raise AuthoringError("EMPTY_INPUT")
    if size > MAX_BYTES:
        raise AuthoringError("INPUT_TOO_LARGE")
    try:
        payload = bound.read_text(encoding="utf-8")
        data = json.loads(payload)
    except (OSError, UnicodeDecodeError, json.JSONDecodeError, TypeError, ValueError) as exc:
        raise AuthoringError("DRAFT_FIELDS") from exc
    if not isinstance(data, dict):
        raise AuthoringError("DRAFT_FIELDS")
    return data


def _suche_enumerate_ids(folder: Path, id_re: re.Pattern[str], budget: int) -> tuple[list[str], bool]:
    """Lazy bounded directory enumeration. Does not validate or load objects.

    Consumes at most max(0, budget) + one sentinel entries via os.scandir.
    Every directory entry counts (ineligible names, files, symlinks). Eligible
    names collected within the cap are sorted only after the bound. Zero budget
    inspects at most one entry (sentinel) and never walks unboundedly.
    """
    if not folder.is_dir() or folder.is_symlink():
        return [], False
    cap = max(0, int(budget))
    names: list[str] = []
    more = False
    consumed = 0
    with os.scandir(folder) as entries:
        for entry in entries:
            hook = _SUCHE_ENTRY_HOOK
            if hook is not None:
                hook(str(folder), entry.name)
            consumed += 1
            if consumed > cap:
                more = True
                break
            try:
                if entry.is_symlink() or not entry.is_dir(follow_symlinks=False):
                    continue
            except OSError:
                continue
            if id_re.fullmatch(entry.name) is None:
                continue
            names.append(entry.name)
    names.sort()
    return names, more


def _suche_guard_source_payload(root: Path, source_id: str) -> None:
    if not isinstance(source_id, str) or SOURCE_ID_RE.fullmatch(source_id) is None:
        raise AuthoringError("FOREIGN_SOURCE_IDENTITY")
    source_dir = root / "sources" / source_id
    if source_dir.is_symlink() or not source_dir.is_dir():
        raise AuthoringError("SOURCE_NOT_FOUND")
    payload = source_dir / "payload.bin"
    _suche_assert_contained(source_dir, payload)
    if payload.is_symlink():
        raise AuthoringError("SYMLINK_DENIED")
    if not payload.is_file():
        raise AuthoringError("SOURCE_NOT_FOUND")
    size = payload.stat().st_size
    if size == 0:
        raise AuthoringError("EMPTY_INPUT")
    if size > MAX_BYTES:
        raise AuthoringError("INPUT_TOO_LARGE")


def _suche_guard_source_meta(root: Path, source_id: str) -> None:
    if not isinstance(source_id, str) or SOURCE_ID_RE.fullmatch(source_id) is None:
        raise AuthoringError("FOREIGN_SOURCE_IDENTITY")
    source_dir = root / "sources" / source_id
    if source_dir.is_symlink() or not source_dir.is_dir():
        raise AuthoringError("SOURCE_NOT_FOUND")
    _suche_read_bounded_json(source_dir, source_dir / "meta.json")


def _suche_bounded_dir_preflight(
    draft_root: Path,
    folder: Path,
    *,
    limit: int,
    revision_json: bool,
) -> int:
    """Lazy scandir of folder: cap+one sentinel; count every entry."""
    if folder.is_symlink():
        raise AuthoringError("SYMLINK_DENIED")
    if not folder.is_dir():
        return 0
    _suche_assert_contained(draft_root, folder)
    cap = max(0, int(limit))
    kept = 0
    consumed = 0
    with os.scandir(folder) as entries:
        for entry in entries:
            hook = _SUCHE_ENTRY_HOOK
            if hook is not None:
                hook(str(folder), entry.name)
            consumed += 1
            if consumed > cap:
                raise AuthoringError("SEARCH_HISTORY_BUDGET")
            try:
                if entry.is_symlink():
                    raise AuthoringError("SYMLINK_DENIED")
                is_file = entry.is_file(follow_symlinks=False)
                is_dir = entry.is_dir(follow_symlinks=False)
            except AuthoringError:
                raise
            except OSError as exc:
                raise AuthoringError("SYMLINK_DENIED") from exc
            path = folder / entry.name
            _suche_assert_contained(draft_root, path)
            if not is_file:
                if is_dir:
                    continue
                raise AuthoringError("SYMLINK_DENIED")
            if not entry.name.endswith(".json"):
                continue
            size = entry.stat(follow_symlinks=False).st_size
            if size <= 0:
                raise AuthoringError("EMPTY_INPUT")
            if size > MAX_BYTES:
                raise AuthoringError("INPUT_TOO_LARGE")
            stem = Path(entry.name).stem
            if revision_json:
                if not stem.isdigit() or stem != str(int(stem)) or int(stem) < 1:
                    raise AuthoringError("REVISION_DENIED")
                kept += 1
            else:
                kept += 1
    return kept


def _suche_guard_draft_history(root: Path, draft_id: str) -> int:
    """Search-only history/feedback bound before load_revision traversal."""
    if DRAFT_ID_RE.fullmatch(draft_id) is None:
        raise AuthoringError("DRAFT_ID_DENIED")
    draft = root / "drafts" / draft_id
    if draft.is_symlink() or not draft.is_dir():
        raise AuthoringError("DRAFT_NOT_FOUND")
    revisions = draft / "revisions"
    feedback = draft / "feedback"
    if revisions.is_symlink() or not revisions.is_dir():
        raise AuthoringError("SYMLINK_DENIED")
    if feedback.is_symlink() or (feedback.exists() and not feedback.is_dir()):
        raise AuthoringError("SYMLINK_DENIED")
    count = _suche_bounded_dir_preflight(
        draft, revisions, limit=SUCHE_HISTORY_LIMIT, revision_json=True,
    )
    if feedback.is_dir():
        _suche_bounded_dir_preflight(
            draft, feedback, limit=SUCHE_HISTORY_LIMIT, revision_json=False,
        )
    if count < 1:
        raise AuthoringError("DRAFT_NOT_FOUND")
    return count


def _suche_preflight_draft_head(root: Path, draft_id: str) -> str:
    """Validate meta + head revision source_id and source guards before load_revision.

    Uses the head revision JSON source_id (not draft meta alone). Still requires
    the real load_revision / revision_bound_evidence proof path afterward.
    """
    _suche_guard_draft_history(root, draft_id)
    draft = root / "drafts" / draft_id
    meta = _suche_read_bounded_json(draft, draft / "meta.json")
    head = meta.get("head_revision")
    if type(head) is not int or head < 1:
        raise AuthoringError("REVISION_DENIED")
    record = _suche_read_bounded_json(draft, draft / "revisions" / f"{head}.json")
    source_id = record.get("source_id")
    if not isinstance(source_id, str) or SOURCE_ID_RE.fullmatch(source_id) is None:
        raise AuthoringError("FOREIGN_SOURCE_IDENTITY")
    _suche_guard_source_payload(root, source_id)
    _suche_guard_source_meta(root, source_id)
    return source_id


def search_local(workspace: str, query: str, art: str) -> dict[str, Any]:
    """Shared local Search & Triage over validated heads only. No new store.

    Scan budget applies before object validation/load. Does not call unbounded
    list_sources/list_drafts. History/payload helpers are guarded first.
    Source hits never assert draft association from meta-only or partial scans.
    """
    if art not in SUCHE_ART:
        raise AuthoringError("SEARCH_FILTER_DENIED")
    q = query.strip()
    if len(q) > SUCHE_Q_MAX:
        raise AuthoringError("SEARCH_SELECTOR_DENIED")
    if not q:
        return _suche_empty_pack("EMPTY_QUERY", "", art)
    tokens = _suche_tokens(q)
    if not tokens:
        return _suche_empty_pack("NO_MATCH", q, art)

    want_source = art in ("alle", "quelle")
    want_draft = art in ("alle", "entwurf")
    want_claim = art in ("alle", "claim")
    results: list[dict[str, Any]] = []
    scanned = 0
    skipped = 0
    scan_exhausted = False

    if not _present(workspace):
        return {
            "state": "NO_MATCH",
            "q": q,
            "art": art,
            "results": [],
            "scanned": 0,
            "skipped": 0,
            "limited": False,
            "scan_exhausted": False,
            "incomplete": False,
        }

    root = _workspace_dir(workspace)
    remaining = SUCHE_SCAN_LIMIT
    source_ids: list[str] = []
    draft_ids: list[str] = []
    if want_source:
        source_ids, sources_more = _suche_enumerate_ids(root / "sources", SOURCE_ID_RE, remaining)
        remaining -= len(source_ids)
        scan_exhausted = scan_exhausted or sources_more
    if want_draft or want_claim:
        draft_ids, drafts_more = _suche_enumerate_ids(root / "drafts", DRAFT_ID_RE, remaining)
        scan_exhausted = scan_exhausted or drafts_more

    if want_source:
        for source_id in source_ids:
            scanned += 1
            try:
                _suche_guard_source_payload(root, source_id)
                _suche_guard_source_meta(root, source_id)
                source = _public_source(_source_record(root, source_id))
                blob = " ".join(
                    str(source.get(key) or "")
                    for key in (
                        "source_id",
                        "sha256",
                        "attribution",
                        "rights_verification",
                        "relative_path",
                        "local_source_revision",
                    )
                )
                if not _suche_match(blob, tokens):
                    continue
                results.append({
                    "kind": "quelle",
                    "scope": "CURRENT_SOURCE",
                    "source_id": source["source_id"],
                    "sha256": source["sha256"],
                    "local_source_revision": source["local_source_revision"],
                    "rights_verification": source["rights_verification"],
                    "attribution": source["attribution"],
                    "draft_association": "NOT_CHECKED",
                    "title": source["source_id"],
                    "sort": ("0", source["source_id"], "", "", ""),
                })
            except (AuthoringError, KeyError, TypeError, ValueError, OSError):
                skipped += 1

    if want_draft or want_claim:
        for draft_id in draft_ids:
            scanned += 1
            try:
                _suche_preflight_draft_head(root, draft_id)
                draft = load_revision(workspace, draft_id)
                content = draft.get("content") or {}
                steps = content.get("steps") or []
                if not isinstance(steps, list):
                    raise AuthoringError("DRAFT_FIELDS")
                draft_blob = " ".join(
                    [
                        str(draft.get("draft_id") or ""),
                        str(draft.get("source_id") or ""),
                        str(draft.get("source_sha256") or ""),
                        str(draft.get("title") or ""),
                        str(draft.get("validation_status") or ""),
                        str(content.get("goal") or ""),
                        str(content.get("intended_use") or ""),
                        str(content.get("safety_uncertainty_note") or ""),
                        " ".join(str(step) for step in steps),
                    ]
                )
                if want_draft and _suche_match(draft_blob, tokens):
                    results.append({
                        "kind": "entwurf",
                        "scope": "CURRENT_HEAD",
                        "draft_id": draft["draft_id"],
                        "revision": draft["revision"],
                        "head_revision": draft["head_revision"],
                        "source_id": draft["source_id"],
                        "source_sha256": draft["source_sha256"],
                        "title": draft["title"],
                        "validation_status": draft["validation_status"],
                        "rights_verification": draft.get("rights_verification") or "NOT_VERIFIED",
                        "review_preview": draft.get("review_preview") or "BLOCKED_REVIEW_PREVIEW",
                        "sort": ("1", draft["draft_id"], f"{int(draft['revision']):09d}", "", ""),
                    })
                if want_claim:
                    claims = content.get("claims") or []
                    if not isinstance(claims, list):
                        raise AuthoringError("DRAFT_FIELDS")
                    for claim in claims:
                        label = str(claim.get("label") or "")
                        locator = str(claim.get("locator") or "")
                        ordinal = claim.get("ordinal")
                        claim_blob = f"{label} {locator} {ordinal}"
                        if not _suche_match(claim_blob, tokens):
                            continue
                        try:
                            ordinal_n = int(ordinal)
                            _suche_preflight_draft_head(root, draft["draft_id"])
                            bundle = revision_bound_evidence(
                                workspace, draft["draft_id"], int(draft["revision"]), str(ordinal_n),
                            )
                        except (AuthoringError, TypeError, ValueError, KeyError, OSError):
                            skipped += 1
                            continue
                        bound = bundle["claim"]
                        results.append({
                            "kind": "claim",
                            "scope": "CURRENT_HEAD",
                            "draft_id": draft["draft_id"],
                            "revision": draft["revision"],
                            "head_revision": draft["head_revision"],
                            "ordinal": bound["ordinal"],
                            "locator": bound["locator"],
                            "label": bound["label"],
                            "source_id": draft["source_id"],
                            "source_sha256": draft["source_sha256"],
                            "proof": bound["local_slice_proof_sha256"],
                            "rights_verification": "NOT_VERIFIED",
                            "review_preview": draft.get("review_preview") or "BLOCKED_REVIEW_PREVIEW",
                            "title": label or locator,
                            "sort": (
                                "2",
                                draft["draft_id"],
                                f"{int(draft['revision']):09d}",
                                f"{int(bound['ordinal']):03d}",
                                bound["locator"],
                            ),
                        })
            except (AuthoringError, KeyError, TypeError, ValueError, OSError):
                skipped += 1

    results.sort(key=lambda item: item["sort"])
    limited = len(results) > SUCHE_RESULT_LIMIT
    trimmed = results[:SUCHE_RESULT_LIMIT]
    incomplete = bool(scan_exhausted)
    if trimmed:
        state = "RESULTS"
    elif incomplete:
        state = "INCOMPLETE"
    else:
        state = "NO_MATCH"
    return {
        "state": state,
        "q": q,
        "art": art,
        "results": trimmed,
        "scanned": scanned,
        "skipped": skipped,
        "limited": limited,
        "scan_exhausted": scan_exhausted,
        "incomplete": incomplete,
    }


def _open_variant_tier(reason: str = "NOT_DEFINED") -> dict[str, Any]:
    return {
        "status": "PROTOCOL_OPEN",
        "reason": reason,
        "steps": [],
        "mandatory": [],
        "duration": "UNKNOWN",
        "plan_time_only": True,
    }


def _denied_variant_tier(reason: str) -> dict[str, Any]:
    return {
        "status": "DENIED",
        "reason": reason,
        "steps": [],
        "mandatory": [],
        "duration": "UNKNOWN",
        "plan_time_only": True,
    }


def pinned_protocol_variant_slots(protocol_version_id: str) -> dict[str, Any]:
    """Classify immutable PD01/PA05 pins. No lower variants, no duration."""
    version = (protocol_version_id or "").strip().casefold()
    flags = {
        "scope": "SYNTHETIC_TEST_ONLY",
        "admission": "NOT_ADMITTED",
        "execution": "NON_EXECUTABLE",
        "personal_values": "ABSENT",
        "duration": "UNKNOWN",
    }
    if version == PIN_PD01_VERSION:
        return {
            **flags,
            "protocol_id": PIN_PD01_PROTOCOL,
            "protocol_version_id": PIN_PD01_VERSION,
            "stages": {
                "IDEAL": {
                    "status": "DEFINED",
                    "title": "Morgen-Check-in",
                    "steps": ["Notiere eine Priorität für heute."],
                    "mandatory": ["Notiere eine Priorität für heute."],
                    "duration": "UNKNOWN",
                },
                "STANDARD": _open_variant_tier("NO_EXPLICIT_REDUCED_VARIANT"),
                "MINIMAL": _open_variant_tier("NO_EXPLICIT_MINIMAL_VARIANT"),
            },
        }
    if version == PIN_PA05_VERSION:
        return {
            **flags,
            "protocol_id": PIN_PA05_PROTOCOL,
            "protocol_version_id": PIN_PA05_VERSION,
            "stages": {
                "IDEAL": {
                    "status": "DEFINED",
                    "title": None,
                    "steps": [],
                    "steps_status": "UNKNOWN",
                    "note": "VERSION_PIN_ONLY",
                    "duration": "UNKNOWN",
                },
                "STANDARD": _open_variant_tier("NO_EXPLICIT_REDUCED_VARIANT"),
                "MINIMAL": _open_variant_tier("NO_EXPLICIT_MINIMAL_VARIANT"),
            },
        }
    return {
        **flags,
        "protocol_version_id": protocol_version_id,
        "stages": {
            "IDEAL": _open_variant_tier("PROTOCOL_NOT_IN_PINNED_CATALOG"),
            "STANDARD": _open_variant_tier("PROTOCOL_NOT_IN_PINNED_CATALOG"),
            "MINIMAL": _open_variant_tier("PROTOCOL_NOT_IN_PINNED_CATALOG"),
        },
    }


def _variant_sidecar_path(root: Path, draft_id: str, revision: int) -> Path:
    folder = root / VARIANT_SIDECAR_DIR
    name = f"{draft_id}-r{revision}.json"
    return folder / name


def _strict_positive_int(value: Any) -> int | None:
    if type(value) is not int or value < 1 or value > 999_999_999:
        return None
    return value


def _load_variant_sidecar(root: Path, identity: dict[str, Any]) -> dict[str, Any] | None:
    rev = _strict_positive_int(identity.get("revision"))
    if rev is None:
        return {"_invalid": "UNVERIFIED_DEFINITION"}
    path = _variant_sidecar_path(root, identity["draft_id"], rev)
    if not path.exists():
        return None
    try:
        data = _suche_read_bounded_json(root, path)
    except AuthoringError:
        return {"_invalid": "UNVERIFIED_DEFINITION"}
    required = {
        "draft_id", "revision", "content_digest", "source_id", "source_sha256",
        "source_local_revision", "definition_revision", "definition_digest",
        "mandatory", "tiers",
    }
    if set(data) != required:
        return {"_invalid": "UNVERIFIED_DEFINITION"}
    for key in ("draft_id", "content_digest", "source_id", "source_sha256"):
        if data.get(key) != identity.get(key):
            return {"_invalid": "PIN_MISMATCH"}
    sidecar_rev = _strict_positive_int(data.get("revision"))
    sidecar_src = _strict_positive_int(data.get("source_local_revision"))
    sidecar_def = _strict_positive_int(data.get("definition_revision"))
    identity_src = _strict_positive_int(identity.get("source_local_revision"))
    if sidecar_rev is None or sidecar_src is None or sidecar_def is None:
        return {"_invalid": "UNVERIFIED_DEFINITION"}
    if sidecar_rev != rev or sidecar_src != identity_src:
        return {"_invalid": "PIN_MISMATCH"}
    if data.get("source_id") != PINNED_SOURCE_ID:
        return {"_invalid": "PIN_MISMATCH"}
    if data.get("definition_digest") != PIN_VARIANT_NEUTRAL_DIGEST:
        return {"_invalid": "DEFINITION_DIGEST_MISMATCH"}
    if data.get("mandatory") != PIN_VARIANT_NEUTRAL_MAPPING["mandatory"]:
        return {"_invalid": "PIN_MISMATCH"}
    if data.get("tiers") != PIN_VARIANT_NEUTRAL_MAPPING["tiers"]:
        return {"_invalid": "PIN_MISMATCH"}
    return data


def revision_variant_preview(workspace: str, draft_id: str, revision: Any | None = None) -> dict[str, Any]:
    """Read-only IDEAL/STANDARD/MINIMAL slots for one exact local revision."""
    loaded = load_revision(workspace, draft_id, revision)
    root = _workspace_dir(workspace)
    source = _source_record(root, loaded["source_id"])
    steps = list(loaded["content"]["steps"])
    identity = {
        "draft_id": loaded["draft_id"],
        "revision": loaded["revision"],
        "content_digest": loaded["content_digest"],
        "source_id": loaded["source_id"],
        "source_sha256": loaded["source_sha256"],
        "source_local_revision": source["local_source_revision"],
    }
    pack = {
        "scope": "LOCAL_DRAFT",
        "admission": "NOT_ADMITTED",
        "execution": "NON_EXECUTABLE",
        "personal_values": "ABSENT",
        "duration": "UNKNOWN",
        "identity": identity,
        "definition_revision": None,
        "definition_digest": None,
        "stages": {
            "IDEAL": {
                "status": "DEFINED",
                "steps": steps,
                "mandatory": list(steps),
                "duration": "UNKNOWN",
            },
            "STANDARD": _open_variant_tier(),
            "MINIMAL": _open_variant_tier(),
        },
    }
    sidecar = _load_variant_sidecar(root, identity)
    if sidecar is None:
        return pack
    if sidecar.get("_invalid"):
        reason = str(sidecar["_invalid"])
        pack["stages"]["STANDARD"] = _denied_variant_tier(reason)
        pack["stages"]["MINIMAL"] = _denied_variant_tier(reason)
        return pack
    if list(steps) != list(PIN_VARIANT_NEUTRAL_STEPS):
        pack["stages"]["STANDARD"] = _denied_variant_tier("PIN_MISMATCH")
        pack["stages"]["MINIMAL"] = _denied_variant_tier("PIN_MISMATCH")
        return pack
    # A neutral mapping preserves every step; it cannot establish a reduction.
    for name in ("STANDARD", "MINIMAL"):
        pack["stages"][name] = _open_variant_tier("NO_DISTINCT_SOURCE_BACKED_VARIANT")
    return pack


def _variant_preview_html(pack: dict[str, Any]) -> str:
    ident = pack["identity"]
    labels = {"IDEAL": "IDEAL", "STANDARD": "STANDARD", "MINIMAL": "MINIMAL"}
    cards = []
    for name in ("IDEAL", "STANDARD", "MINIMAL"):
        tier = pack["stages"][name]
        status = tier["status"]
        body = (
            f'<p class="kind">{_esc(labels[name])}</p>'
            f'<p class="meta" data-variant-status="{_esc(status)}">{_esc(status)}'
            + (f' · {_esc(tier.get("reason") or "")}' if tier.get("reason") else "")
            + "</p>"
            f'<p class="meta">Dauer {_esc(tier.get("duration") or "UNKNOWN")}</p>'
        )
        if status == "DEFINED":
            items = []
            mandatory = set(tier.get("mandatory") or [])
            for step in tier.get("steps") or []:
                mark = "pflicht" if step in mandatory else "optional"
                items.append(f'<li data-step-kind="{mark}">{_esc(step)} ({_esc(mark)})</li>')
            body += f"<ol>{''.join(items)}</ol>" if items else '<p class="meta">Keine belegten Schritte.</p>'
        elif status == "PROTOCOL_OPEN":
            body += (
                '<p class="meta">Keine explizite niedrigere Variante. '
                "Nur die Planzeit darf gekürzt werden. Das Protokoll bleibt unverändert.</p>"
            )
        else:
            body += '<p class="error">Keine Ersatzauswahl. Kein latest.</p>'
        cards.append(
            f'<li data-variant-tier="{_esc(name)}" data-variant-status="{_esc(status)}">{body}</li>'
        )
    digest = pack.get("definition_digest") or ""
    def_rev = pack.get("definition_revision")
    return (
        '<section class="variant-preview" id="variant-preview" aria-labelledby="variant-preview-title">'
        '<h2 id="variant-preview-title">Rückbauvorschau</h2>'
        '<p class="meta">TEST_ONLY · LOCAL_DRAFT · NOT_ADMITTED · NON_EXECUTABLE · keine persönlichen Lastwerte</p>'
        f'<p class="meta">draft {_esc(ident["draft_id"])} · Revision {_esc(ident["revision"])}</p>'
        + _diag("content_digest", ident["content_digest"])
        + f'<p class="meta">source {_esc(ident["source_id"])} · local_source_revision {_esc(ident["source_local_revision"])}</p>'
        + _diag("source_sha256", ident["source_sha256"])
        + (
            f'<p class="meta">definition_revision {_esc(def_rev)}</p>' + _diag("definition_digest", digest)
            if def_rev is not None
            else '<p class="meta">definition_revision NOT_DEFINED</p>'
        )
        + f'<ul class="variants">{"".join(cards)}</ul>'
        + "</section>"
    )


def span_preview(workspace: str, source_id: str, first: int, last: int) -> str:
    if SOURCE_ID_RE.fullmatch(source_id) is None:
        raise AuthoringError("FOREIGN_SOURCE_IDENTITY")
    record = _source_record(_workspace_dir(workspace), source_id)
    data = record["bytes"]
    if first < 0 or last < first or last >= len(data):
        raise AuthoringError("OUT_OF_RANGE_EVIDENCE_SPAN")
    return data[first:last + 1].decode("utf-8")


def _query_one(query: dict[str, list[str]], key: str) -> str:
    values = query.get(key) or []
    if len(values) > 1:
        raise AuthoringError("DUPLICATE_FIELD")
    return values[0] if values else ""


def _parse_evidenz_query(raw: str) -> dict[str, list[str]]:
    if len(raw) > EVIDENZ_QUERY_MAX or raw.count("&") >= EVIDENZ_FIELD_MAX:
        raise AuthoringError("EVIDENCE_SELECTOR_DENIED")
    return parse_qs(raw, keep_blank_values=True)


def _ascii_positive_int(raw: str, pattern: re.Pattern[str], code: str) -> int:
    if pattern.fullmatch(raw) is None:
        raise AuthoringError(code)
    return int(raw)


def _evidenz_href(draft_id: str, revision: int, claim: Any) -> str:
    return "/evidenz?" + urlencode({"draft": draft_id, "rev": str(revision), "claim": str(claim)})


def _slice_excerpt(data: bytes, start: int, end: int) -> dict[str, str]:
    raw = data[start:end]
    try:
        text = raw.decode("utf-8")
        if text.encode("utf-8") != raw:
            raise UnicodeDecodeError("utf-8", raw, 0, len(raw), "roundtrip")
        return {"kind": "UTF8_TEXT", "text": text, "byte_hex": ""}
    except UnicodeDecodeError:
        return {"kind": "BYTE_SLICE_NOT_UTF8", "text": "", "byte_hex": raw.hex()}


def revision_bound_evidence(workspace: str, draft_id: str, revision: int, selector: str) -> dict[str, Any]:
    head = load_revision(workspace, draft_id)
    known = {int(item["revision"]) for item in head.get("history") or []}
    if revision not in known:
        raise AuthoringError("REVISION_DENIED")
    loaded = load_revision(workspace, draft_id, revision)
    source = _source_record(_workspace_dir(workspace), loaded["source_id"])
    if source["sha256"] != loaded["source_sha256"]:
        raise AuthoringError("SOURCE_HASH_MISMATCH")
    raw_claims = [
        {"locator": item["locator"], "label": item["label"], "source_id": loaded["source_id"]}
        for item in loaded["content"]["claims"]
    ]
    spans = _span_records(raw_claims, loaded["source_id"], source["bytes"], source["sha256"])
    stored = {item["ordinal"]: item for item in loaded["content"]["claims"]}
    for span in spans:
        prior = stored.get(span["ordinal"])
        if (
            prior is None
            or prior.get("local_slice_proof_sha256") != span["local_slice_proof_sha256"]
            or prior.get("locator") != span["locator"]
        ):
            raise AuthoringError("SOURCE_HASH_MISMATCH")
    key = selector.strip()
    if EVIDENZ_ORDINAL_RE.fullmatch(key):
        matched = [item for item in spans if item["ordinal"] == int(key)]
    elif CANONICAL_LOCATOR.fullmatch(key):
        matched = [item for item in spans if item["locator"] == key]
    else:
        raise AuthoringError("CLAIM_SELECTOR_DENIED")
    if len(matched) != 1:
        raise AuthoringError("CLAIM_NOT_FOUND")
    claim = matched[0]
    return {
        "loaded": loaded,
        "source": source,
        "spans": spans,
        "claim": claim,
        "excerpt": _slice_excerpt(source["bytes"], claim["byte_start"], claim["byte_end_exclusive"]),
        "is_head": loaded["revision"] == loaded["head_revision"],
    }


def _claim_text(content: dict[str, Any]) -> str:
    lines = []
    for item in content.get("claims") or []:
        lines.append(f"{item.get('locator', '')} {item.get('label', '')}".strip())
    return "\n".join(lines)


def diff_fields(left: dict[str, Any], right: dict[str, Any]) -> list[tuple[str, str]]:
    rows = []
    pairs = (
        ("title", left["content"]["title"], right["content"]["title"]),
        ("intended_use", left["content"]["intended_use"], right["content"]["intended_use"]),
        ("goal", left["content"]["goal"], right["content"]["goal"]),
        ("steps", "\n".join(left["content"]["steps"]), "\n".join(right["content"]["steps"])),
        ("safety", left["content"]["safety_uncertainty_note"], right["content"]["safety_uncertainty_note"]),
        ("owning_module_ref", left["content"]["owning_module_ref"], right["content"]["owning_module_ref"]),
        ("taxonomy_version_ref", left["content"]["taxonomy_version_ref"], right["content"]["taxonomy_version_ref"]),
        ("claims", _claim_text(left["content"]), _claim_text(right["content"])),
    )
    for name, old, new in pairs:
        matcher = difflib.SequenceMatcher(a=old, b=new)
        chunks = []
        for tag, i1, i2, j1, j2 in matcher.get_opcodes():
            if tag == "equal":
                chunks.append(_esc(old[i1:i2]))
            elif tag == "insert":
                chunks.append(f"<ins>{_esc(new[j1:j2])}</ins>")
            elif tag == "delete":
                chunks.append(f"<del>{_esc(old[i1:i2])}</del>")
            else:
                chunks.append(f"<del>{_esc(old[i1:i2])}</del><ins>{_esc(new[j1:j2])}</ins>")
        rows.append((name, "".join(chunks) or "(unchanged)"))
    return rows


def provenance_svg(source: dict[str, Any] | None, draft: dict[str, Any] | None) -> str:
    if not source and not draft:
        return '<p class="empty">Keine gebundene Provenienz.</p>'
    src = _esc((source or {}).get("source_id") or "")
    sha = _esc(((source or {}).get("sha256") or "")[:12])
    dst = _esc((draft or {}).get("draft_id") or "")
    boxes = ['<div class="prov"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 90" role="img" aria-label="Local source to draft derivation">']
    if source and draft:
        boxes.append(
            f'<rect x="8" y="20" width="150" height="50" rx="12" fill="#e7f6f2" stroke="#395b64"/>'
            f'<text x="83" y="42" text-anchor="middle" font-size="11">{src}</text>'
            f'<text x="83" y="58" text-anchor="middle" font-size="10">{sha}</text>'
            '<line x1="158" y1="45" x2="232" y2="45" stroke="#142d37"/>'
            '<polygon points="232,40 244,45 232,50" fill="#142d37"/>'
            '<rect x="244" y="20" width="120" height="50" rx="12" fill="#fff" stroke="#395b64"/>'
            '<text x="304" y="50" text-anchor="middle" font-size="11">byte spans</text>'
            '<line x1="364" y1="45" x2="438" y2="45" stroke="#142d37"/>'
            '<polygon points="438,40 450,45 438,50" fill="#142d37"/>'
            f'<rect x="450" y="20" width="62" height="50" rx="12" fill="#142d37"/>'
            f'<text x="481" y="50" text-anchor="middle" font-size="10" fill="#f3f6f6">{_esc(dst[-6:])}</text>'
        )
    elif source:
        boxes.append(
            f'<rect x="8" y="20" width="150" height="50" rx="12" fill="#e7f6f2" stroke="#395b64"/>'
            f'<text x="83" y="42" text-anchor="middle" font-size="11">{src}</text>'
            f'<text x="83" y="58" text-anchor="middle" font-size="10">{sha}</text>'
        )
    else:
        boxes.append(
            f'<rect x="8" y="20" width="180" height="50" rx="12" fill="#142d37"/>'
            f'<text x="98" y="50" text-anchor="middle" font-size="11" fill="#f3f6f6">{_esc(dst[-12:])}</text>'
        )
    boxes.append("</svg></div>")
    return "".join(boxes)


def _shell(nav: str, query: str, main: str, aside: str, notice: str = "") -> str:
    links = []
    for href, label in (
        ("/suche", "Suche"),
        ("/quellen", "Quellen"),
        ("/protokolle", "Protokolle"),
        ("/review", "Review"),
        ("/versionen", "Versionen"),
        ("/evidenz", "Evidenz"),
        ("/taxonomie", "Taxonomie"),
    ):
        current = ' aria-current="page"' if href == nav else ""
        links.append(f'<a href="{href}"{current}>{label}</a>')
    alert = f'<p class="error" role="alert">{_esc(notice)}</p>' if notice else ""
    sidebar_form = ""
    if nav != "/suche":
        sidebar_form = (
            '<form method="get" action="' + nav + '">'
            f'<label for="q">Suche lokale Einträge</label>'
            f'<input id="q" name="q" value="{_esc(query)}" maxlength="64">'
            '<input type="submit" value="Filtern">\n</form>\n'
        )
    return (
        "<!DOCTYPE html>\n<html lang=\"de\">\n<head>\n"
        "<meta charset=\"utf-8\">\n"
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
        f'<meta http-equiv="Content-Security-Policy" content="{CSP}">\n'
        "<title>KDB Knowledge Studio. Synthetische Vorschau</title>\n"
        f"<style>\n{CSS}\n</style>\n</head>\n<body>\n"
        "<header>\n"
        f'<p class="banner">{_esc(BANNER)}</p>\n'
        f'<p class="gates">{_esc(GATES)}</p>\n'
        "</header>\n"
        '<div class="shell">\n'
        f'<nav class="sidebar" aria-label="Studio">\n'
        "<h2>Knowledge Operations</h2>\n"
        '<div class="nav-links">'
        + "".join(links)
        + "</div>"
        + sidebar_form
        + "</nav>\n"
        f"<main>\n{alert}{main}</main>\n"
        f"<aside>\n{aside}\n</aside>\n"
        "</div>\n</body>\n</html>\n"
    )


def _denial_shell(code: str) -> str:
    main = (
        "<h1>Revisionsevidenz</h1>"
        f'<p class="error" role="alert">{_esc(code)}</p>'
        "<p>Keine Ersatzauswahl. Historische Revisionen bleiben unveränderlich.</p>"
    )
    aside = (
        "<h2>Status</h2>"
        "<p>Lokale Ablehnung. Keine erneute Quellen- oder Entwurfslesung.</p>"
    )
    return _shell("/evidenz", "", main, aside, code)


class Studio:
    def __init__(self, workspace: str):
        self.workspace = _workspace_ok(workspace)
        self.nonce = secrets.token_urlsafe(24)
        self.port = 0
        self.httpd: ThreadingHTTPServer | None = None

    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}/quellen"

    def _loopback_endpoint(self, hostname: str | None, port: int | None, scheme: str | None = "http") -> bool:
        if hostname not in ("127.0.0.1", "localhost"):
            return False
        if scheme not in (None, "", "http"):
            return False
        expected = 80 if port is None else port
        return expected == self.port

    def _host_ok(self, handler: BaseHTTPRequestHandler) -> bool:
        raw = (handler.headers.get("Host") or "").strip()
        if not raw or raw.startswith("["):
            return False
        name, sep, port_raw = raw.partition(":")
        if sep:
            if not port_raw.isdigit():
                return False
            host_port = int(port_raw)
        else:
            host_port = None
        if not self._loopback_endpoint(name, host_port):
            return False
        origin = handler.headers.get("Origin")
        if origin:
            parsed = urlparse(origin)
            if not self._loopback_endpoint(parsed.hostname, parsed.port, parsed.scheme):
                return False
        return True

    def _nonce_ok(self, fields: dict[str, list[str]]) -> bool:
        got = (fields.get("nonce") or [""])[0]
        return bool(got) and secrets.compare_digest(got, self.nonce)

    def _hidden(self) -> str:
        return f'<input type="hidden" name="nonce" value="{_esc(self.nonce)}">'

    def _status_aside(self, source=None, draft=None) -> str:
        try:
            src_n = len(list_sources(self.workspace))
        except AuthoringError:
            src_n = 0
        try:
            dr_n = len(list_drafts(self.workspace))
        except AuthoringError:
            dr_n = 0
        bits = [
            f"<h2>Status</h2><p>Quellen {src_n}</p><p>Entwürfe {dr_n}</p>",
            "<p>publication unavailable. NOT_ADMITTED NOT_PUBLISHED NON_EXECUTABLE</p>",
            "<p>review_preview BLOCKED_REVIEW_PREVIEW</p>",
        ]
        if source:
            bits.append(f"<p>source {_esc(source['source_id'])}</p>")
            bits.append(_diag("sha256", source["sha256"]))
            bits.append(f"<p>rights {_esc(source['rights_verification'])}</p>")
        if draft:
            bits.append(_diag("draft", f"{draft['draft_id']} r{draft['revision']}"))
            bits.append(f"<p>validation {_esc(draft['validation_status'])}</p>")
            bits.append(_diag("unresolved", " ".join(draft.get("unresolved") or [])))
        bits.append(provenance_svg(source, draft))
        return "\n".join(bits)

    def _suche_status_aside(self) -> str:
        """Search-only status. No eager list_sources/list_drafts."""
        return "\n".join(
            [
                "<h2>Status</h2>",
                "<p id=\"suche-status-scope\">Suche: begrenzter Scan aktueller Heads</p>",
                "<p>publication unavailable. NOT_ADMITTED NOT_PUBLISHED NON_EXECUTABLE</p>",
                "<p>review_preview BLOCKED_REVIEW_PREVIEW</p>",
                provenance_svg(None, None),
            ]
        )

    def page_quellen(self, query: str, notice: str = "", first: str = "", last: str = "") -> str:
        all_sources = list_sources(self.workspace)
        sources = filter_records(all_sources, query)
        source = sources[0] if sources else None
        preview = ""
        if source and first.isdigit() and last.isdigit():
            try:
                preview = span_preview(self.workspace, source["source_id"], int(first), int(last))
            except AuthoringError as exc:
                notice = notice or exc.code
        if not all_sources:
            main = (
                "<h1>Quellen</h1>"
                '<p class="empty">Keine lokale Quelle. Pinned fixture '
                f"{_esc(PINNED_FIXTURE)} is the only capture input.</p>"
                '<form method="post" action="/capture">'
                f"{self._hidden()}"
                '<input type="submit" value="Capture pinned fixture">'
                "</form>"
            )
            return _shell("/quellen", query, main, self._status_aside(), notice)
        if not source:
            main = (
                "<h1>Quellen</h1>"
                '<p class="empty">Keine Treffer in lokalen Quellen. Die erfasste Quelle bleibt vorhanden.</p>'
            )
            return _shell("/quellen", query, main, self._status_aside(all_sources[0]), notice)
        main = (
            "<h1>Quelle und Evidenz</h1>"
            f"<p>source_id {_esc(source['source_id'])}</p>"
            f"<p>local_source_revision {_esc(source['local_source_revision'])}</p>"
            + _diag("sha256", source["sha256"])
            + f"<p>bytes {_esc(source['byte_length'])} path {_esc(source['relative_path'])}</p>"
            + f"<p>attribution {_esc(source['attribution'])} rights {_esc(source['rights_verification'])}</p>"
            + '<form method="get" action="/quellen">'
            + '<label for="first">Byte first</label>'
            + f'<input id="first" name="first" value="{_esc(first or "66")}" inputmode="numeric">'
            + '<label for="last">Byte last inclusive</label>'
            + f'<input id="last" name="last" value="{_esc(last or "84")}" inputmode="numeric">'
            + f'<input type="hidden" name="q" value="{_esc(query)}">'
            + '<input type="submit" value="Preview span">'
            + "</form>"
            + (f"<p>span preview {_esc(preview)}</p>" if preview else "")
            + self._draft_form(source["source_id"])
        )
        return _shell("/quellen", query, main, self._status_aside(source), notice)

    def _draft_form(self, source_id: str, draft: dict[str, Any] | None = None) -> str:
        content = (draft or {}).get("content") or {}
        title = content.get("title") or "Quiet breath before desk work"
        goal = content.get("goal") or "Offer three quiet breaths without medical claim"
        intended = content.get("intended_use") or "Local editorial preparation only"
        steps = "\n".join(content.get("steps") or [
            "Drop the shoulders", "Inhale for four seconds", "Exhale for six seconds",
        ])
        safety = content.get("safety_uncertainty_note") or "Not medical advice. Rights unverified."
        loaded = list(content.get("claims") or [])
        claims = loaded or [
            {"locator": "bytes:66-84", "label": "goal-span"},
            {"locator": "bytes:104-109", "label": "step-one"},
        ]
        module = content.get("owning_module_ref") or UNKNOWN_MODULE
        taxonomy = content.get("taxonomy_version_ref") or UNKNOWN_TAXONOMY
        action = "/edit" if draft else "/create"
        extra = ""
        if draft:
            extra = (
                f'<input type="hidden" name="draft_id" value="{_esc(draft["draft_id"])}">'
                f'<input type="hidden" name="expected_parent" value="{_esc(draft["head_revision"])}">'
            )
        claim_fields = []
        for index, claim in enumerate(claims, start=1):
            claim_fields.append(
                f'<label for="loc{index}">Claim {index} locator</label>'
                f'<input id="loc{index}" name="loc{index}" required value="{_esc(claim.get("locator", ""))}">'
                f'<label for="lab{index}">Claim {index} label</label>'
                f'<input id="lab{index}" name="lab{index}" required value="{_esc(claim.get("label", ""))}">'
            )

        def option(value: str, label: str, current: str) -> str:
            mark = " selected" if current == value else ""
            return f'<option value="{_esc(value)}"{mark}>{_esc(label)}</option>'

        return (
            f'<form method="post" action="{action}">'
            f"{self._hidden()}{extra}"
            f'<input type="hidden" name="source_id" value="{_esc(source_id)}">'
            '<label for="title">Title</label>'
            f'<textarea id="title" name="title" rows="2" required maxlength="512">{_esc(title)}</textarea>'
            '<label for="intended_use">Intended use</label>'
            f'<textarea id="intended_use" name="intended_use" rows="2" required maxlength="512">{_esc(intended)}</textarea>'
            '<label for="goal">Goal</label>'
            f'<textarea id="goal" name="goal" rows="3" required maxlength="512">{_esc(goal)}</textarea>'
            '<label for="steps">Steps, one per line</label>'
            f'<textarea id="steps" name="steps" rows="4" required>{_esc(steps)}</textarea>'
            '<label for="owning_module_ref">Owning module</label>'
            '<select id="owning_module_ref" name="owning_module_ref">'
            + option(UNKNOWN_MODULE, "UNKNOWN_MODULE_NOT_ADMITTED", module)
            + option(PA05_MODULE, "PA05 module unverified", module)
            + "</select>"
            + '<label for="taxonomy_version_ref">Taxonomy</label>'
            + '<select id="taxonomy_version_ref" name="taxonomy_version_ref">'
            + option(UNKNOWN_TAXONOMY, "UNKNOWN_TAXONOMY_NOT_ADMITTED", taxonomy)
            + option(PA05_TAXONOMY, "PA05 taxonomy unverified", taxonomy)
            + "</select>"
            + '<label for="safety_uncertainty_note">Safety / uncertainty</label>'
            + f'<textarea id="safety_uncertainty_note" name="safety" rows="2" required maxlength="512">{_esc(safety)}</textarea>'
            + "".join(claim_fields)
            + '<p class="actions"><input type="submit" value="'
            + ("Save revision" if draft else "Create draft")
            + '"></p>'
            + "</form>"
        )

    def page_protokolle(self, query: str, notice: str = "") -> str:
        all_drafts = list_drafts(self.workspace)
        drafts = filter_records(all_drafts, query)
        if not all_drafts:
            main = '<h1>Protokolle</h1><p class="empty">Keine lokalen Entwürfe.</p>'
            return _shell("/protokolle", query, main, self._status_aside(), notice)
        if not drafts:
            main = '<h1>Protokolle</h1><p class="empty">Keine Treffer in lokalen Entwürfen. Vorhandene Entwürfe bleiben erhalten.</p>'
            return _shell("/protokolle", query, main, self._status_aside(None, all_drafts[0]), notice)
        rows = []
        for item in drafts:
            rows.append(
                "<tr>"
                f'<td><a href="/review?draft={_esc(item["draft_id"])}">{_esc(item["draft_id"])}</a></td>'
                f"<td>{_esc(item['revision'])}</td>"
                f"<td>{_esc(item['title'])}</td>"
                f"<td>{_esc(item['validation_status'])}</td>"
                "</tr>"
            )
        source = next(
            (item for item in list_sources(self.workspace) if item["source_id"] == drafts[0]["source_id"]),
            None,
        )
        main = (
            "<h1>Protokolle</h1>"
            '<div class="table-wrap"><table><thead><tr><th>draft</th><th>rev</th><th>title</th><th>status</th></tr></thead>'
            f"<tbody>{''.join(rows)}</tbody></table></div>"
        )
        return _shell("/protokolle", query, main, self._status_aside(source, drafts[0]), notice)

    def page_review(self, query: str, draft_id: str, notice: str = "", rev: str | None = None) -> str:
        drafts = list_drafts(self.workspace)
        visible = filter_records(drafts, query)
        selected = None
        if draft_id:
            for item in drafts:
                if item["draft_id"] == draft_id:
                    selected = item
                    break
            if selected is None:
                main = '<h1>Review</h1><p class="error" role="alert">DRAFT_NOT_FOUND</p>'
                return _shell("/review", query, main, self._status_aside(), "DRAFT_NOT_FOUND")
            if query and selected["draft_id"] not in {item["draft_id"] for item in visible}:
                main = (
                    f'<h1>Review</h1><p class="empty">Keine Treffer für {_esc(draft_id)} '
                    "in der lokalen Filterung. Der Entwurf bleibt unverändert.</p>"
                )
                return _shell("/review", query, main, self._status_aside(), notice)
        if selected is None:
            if not drafts:
                main = '<h1>Review</h1><p class="empty">Keine Review-Queue. Capture and create a draft first.</p>'
                return _shell("/review", query, main, self._status_aside(), notice)
            if not visible:
                main = '<h1>Review</h1><p class="empty">Keine Treffer in der Review-Queue. Vorhandene Entwürfe bleiben erhalten.</p>'
                return _shell("/review", query, main, self._status_aside(), notice)
            links = "".join(
                f'<li><a href="/review?draft={_esc(item["draft_id"])}">{_esc(item["draft_id"])} '
                f'{_esc(item["title"])}</a></li>'
                for item in visible
            )
            main = f"<h1>Review</h1><ul class=\"cards\">{links}</ul>"
            return _shell("/review", query, main, self._status_aside(), notice)
        try:
            requested = int(selected["revision"])
            if rev is not None:
                requested = _ascii_positive_int(rev, EVIDENZ_REV_RE, "REVISION_DENIED")
                if requested != int(selected["revision"]):
                    raise AuthoringError("REVISION_DENIED")
        except AuthoringError:
            main = '<h1>Review</h1><p class="error" role="alert">REVISION_DENIED</p>'
            return _shell("/review", query, main, self._status_aside(), "REVISION_DENIED")
        source = next((item for item in list_sources(self.workspace) if item["source_id"] == selected["source_id"]), None)
        feedback = []
        for item in selected.get("history") or []:
            loaded = load_revision(self.workspace, selected["draft_id"], int(item["revision"]))
            feedback.extend(loaded.get("feedback") or [])
        if feedback:
            fb_rows = "".join(
                "<li>"
                f"<p>feedback {_esc(item['feedback_id'])}</p>"
                f"<p>rev {_esc(item['bound_revision'])}</p>"
                f"<p>{_esc(item['request'])}</p>"
                "</li>"
                for item in feedback
            )
        else:
            fb_rows = "<li>Keine lokale Änderungsanforderung.</li>"
        claim_links = "".join(
            "<li>"
            f'<a href="{_esc(_evidenz_href(selected["draft_id"], selected["revision"], item["ordinal"]))}">'
            f'Evidenz {_esc(item["ordinal"])} {_esc(item["locator"])}</a>'
            "</li>"
            for item in selected["content"].get("claims") or []
        )
        variant_html = ""
        try:
            pack = revision_variant_preview(self.workspace, selected["draft_id"], requested)
            variant_html = _variant_preview_html(pack)
        except AuthoringError as exc:
            variant_html = (
                '<section class="variant-preview" id="variant-preview">'
                '<h2>Rückbauvorschau</h2>'
                f'<p class="error" role="alert">{_esc(exc.code)}</p>'
                "<p>Keine Ersatzauswahl.</p></section>"
            )
        main = (
            f"<h1>Review {_esc(selected['draft_id'])}</h1>"
            f"<p>revision {_esc(selected['revision'])} parent {_esc(selected['parent_revision'])}</p>"
            + _diag("content_digest", selected["content_digest"])
            + f"<p>review_preview {_esc(selected['review_preview'])}</p>"
            + variant_html
            + "<h2>Revisionsevidenz</h2>"
            + f'<ul class="cards">{claim_links}</ul>'
            + f'<ul class="cards">{fb_rows}</ul>'
            + '<form method="post" action="/feedback">'
            + self._hidden()
            + f'<input type="hidden" name="draft_id" value="{_esc(selected["draft_id"])}">'
            + f'<input type="hidden" name="revision" value="{_esc(selected["revision"])}">'
            + '<label for="request">Local change request</label>'
            + '<input id="request" name="request" required minlength="8" maxlength="512">'
            + '<p class="actions"><input type="submit" value="Record change request"></p>'
            + "</form>"
            + self._draft_form(selected["source_id"], selected)
            + '<form method="post" action="/report">'
            + self._hidden()
            + f'<input type="hidden" name="draft_id" value="{_esc(selected["draft_id"])}">'
            + f'<input type="hidden" name="revision" value="{_esc(selected["revision"])}">'
            + '<p class="actions"><input type="submit" value="Write static report"></p>'
            + "</form>"
        )
        return _shell("/review", query, main, self._status_aside(source, selected), notice)

    def page_versionen(self, query: str, draft_id: str, left: str, right: str, notice: str = "") -> str:
        drafts = list_drafts(self.workspace)
        selected = None
        if draft_id:
            for item in drafts:
                if item["draft_id"] == draft_id:
                    selected = item
                    break
            if selected is None:
                main = '<h1>Versionen</h1><p class="error" role="alert">DRAFT_NOT_FOUND</p>'
                return _shell("/versionen", query, main, self._status_aside(), "DRAFT_NOT_FOUND")
        if selected is None:
            if drafts:
                links = "".join(
                    f'<li><a href="/versionen?draft={_esc(item["draft_id"])}">{_esc(item["draft_id"])}</a></li>'
                    for item in filter_records(drafts, query)
                ) or '<p class="empty">Keine Treffer in lokalen Entwürfen. Vorhandene Entwürfe bleiben erhalten.</p>'
                main = f"<h1>Versionen</h1><ul class=\"cards\">{links}</ul>" if links.startswith("<li>") else f"<h1>Versionen</h1>{links}"
                return _shell("/versionen", query, main, self._status_aside(), notice)
            main = '<h1>Versionen</h1><p class="empty">Kein Vergleich. Zwei Revisionen fehlen.</p>'
            return _shell("/versionen", query, main, self._status_aside(), notice)
        history = selected.get("history") or []
        try:
            left_n = int(left) if left else 1
            right_n = int(right) if right else int(selected["revision"])
            a = load_revision(self.workspace, selected["draft_id"], left_n)
            b = load_revision(self.workspace, selected["draft_id"], right_n)
        except (AuthoringError, ValueError, TypeError) as exc:
            code = getattr(exc, "code", "REVISION_DENIED")
            main = f'<h1>Versionen</h1><p class="error" role="alert">{_esc(code)}</p>'
            source = next(
                (item for item in list_sources(self.workspace) if item["source_id"] == selected["source_id"]),
                None,
            )
            return _shell("/versionen", query, main, self._status_aside(source, selected), notice)
        diffs = diff_fields(a, b)
        diff_html = "".join(f"<tr><th>{_esc(name)}</th><td>{chunk}</td></tr>" for name, chunk in diffs)
        stable = (
            f"<p>source {_esc(a['source_id'])} = {_esc(b['source_id'])}</p>"
            f"<p>source_sha256 {_esc(a['source_sha256'])}</p>"
            f"<p>digest r{left_n} {_esc(a['content_digest'])}</p>"
            f"<p>digest r{right_n} {_esc(b['content_digest'])}</p>"
        )
        def _options(current: int) -> str:
            bits = []
            for item in history:
                mark = " selected" if int(item["revision"]) == current else ""
                bits.append(f'<option value="{item["revision"]}"{mark}>{item["revision"]}</option>')
            return "".join(bits)

        source = next(
            (item for item in list_sources(self.workspace) if item["source_id"] == selected["source_id"]),
            None,
        )
        main = (
            "<h1>Versionsvergleich</h1>"
            '<form method="get" action="/versionen">'
            f'<input type="hidden" name="draft" value="{_esc(selected["draft_id"])}">'
            f'<label for="left">Left</label><select id="left" name="left">{_options(left_n)}</select>'
            f'<label for="right">Right</label><select id="right" name="right">{_options(right_n)}</select>'
            '<input type="submit" value="Compare">'
            "</form>"
            + stable
            + '<p class="actions">'
            + f'<a href="{_esc(_evidenz_href(selected["draft_id"], left_n, 1))}">Evidenz Revision {_esc(left_n)}</a>'
            + f'<a href="{_esc(_evidenz_href(selected["draft_id"], right_n, 1))}">Evidenz Revision {_esc(right_n)}</a>'
            + "</p>"
            + f'<div class="table-wrap"><table><tbody>{diff_html}</tbody></table></div>'
        )
        return _shell("/versionen", query, main, self._status_aside(source, selected), notice)

    def page_evidenz(self, query: dict[str, list[str]], notice: str = "") -> str:
        try:
            extra = set(query) - {"draft", "rev", "claim", "q", "from", "art"}
            if extra:
                raise AuthoringError("EVIDENCE_SELECTOR_DENIED")
            q = _query_one(query, "q")
            draft = _query_one(query, "draft").strip()
            rev_raw = _query_one(query, "rev").strip()
            selector = _query_one(query, "claim").strip()
            from_raw = _query_one(query, "from").strip()
            art_raw = _query_one(query, "art").strip()
            if from_raw or art_raw:
                if from_raw != "suche":
                    raise AuthoringError("EVIDENCE_SELECTOR_DENIED")
                if art_raw and art_raw not in SUCHE_ART:
                    raise AuthoringError("EVIDENCE_SELECTOR_DENIED")
            back_suche = ""
            if from_raw == "suche":
                back_suche = (
                    f'<a href="{_esc(_suche_href(q, art_raw or "alle"))}" '
                    'id="back-to-suche">Zurück zur Suche</a>'
                )
            if not draft and not rev_raw and not selector:
                main = (
                    "<h1>Revisionsevidenz</h1>"
                    '<p class="empty">Keine Auswahl. Öffne eine konkrete Revision aus Review oder Versionen. '
                    "Es wird kein anderer Entwurf substituiert.</p>"
                    + (f'<p class="actions">{back_suche}</p>' if back_suche else "")
                )
                return _shell("/evidenz", q, main, self._status_aside(), notice)
            if not draft or not rev_raw or not selector:
                raise AuthoringError("EVIDENCE_SELECTOR_DENIED")
            rev_n = _ascii_positive_int(rev_raw, EVIDENZ_REV_RE, "REVISION_DENIED")
            if EVIDENZ_ORDINAL_RE.fullmatch(selector) is None and CANONICAL_LOCATOR.fullmatch(selector) is None:
                raise AuthoringError("CLAIM_SELECTOR_DENIED")
            bundle = revision_bound_evidence(self.workspace, draft, rev_n, selector)
            loaded = bundle["loaded"]
            claim = bundle["claim"]
            excerpt = bundle["excerpt"]
            draft_id = loaded["draft_id"]
            rev = loaded["revision"]
            parent = loaded["parent_revision"]
            is_head = bundle["is_head"]
            marker = "HEAD" if is_head else "HISTORICAL_IMMUTABLE"
            claims_html = []
            for span in bundle["spans"]:
                href = _evidenz_href(draft_id, rev, span["ordinal"])
                current = ' aria-current="page"' if span["ordinal"] == claim["ordinal"] else ""
                claims_html.append(
                    f'<li><a href="{_esc(href)}"{current}>'
                    f'#{_esc(span["ordinal"])} {_esc(span["locator"])} {_esc(span["label"])}</a></li>'
                )
            if excerpt["kind"] == "UTF8_TEXT":
                excerpt_html = f'<pre class="excerpt">{_esc(excerpt["text"])}</pre>'
            else:
                excerpt_html = (
                    '<p class="note">BYTE_SLICE_NOT_UTF8. Kein verifizierter Decodetext.</p>'
                    f'<p class="bytehex">{_esc(excerpt["byte_hex"])}</p>'
                )
            feedback = loaded.get("feedback") or []
            if feedback:
                fb_html = "<ul>" + "".join(
                    "<li>"
                    f"<p>{_esc(item['feedback_id'])}</p>"
                    f"<p>bound_revision {_esc(item['bound_revision'])}</p>"
                    f"<p>{_esc(item['request'])}</p>"
                    "</li>"
                    for item in feedback
                ) + "</ul>"
            else:
                fb_html = '<p class="empty">Kein Feedback an diese Revision gebunden.</p>'
            back_review = "/review?" + urlencode({"draft": draft_id})
            left = parent if parent is not None else rev
            right = loaded["head_revision"] if parent is None or parent == rev else rev
            if left == right:
                right = loaded["head_revision"]
            back_versions = "/versionen?" + urlencode({"draft": draft_id, "left": str(left), "right": str(right)})
            editor = (
                f'<a href="{_esc(back_review)}">Zur Bearbeitung des Head</a>'
                if is_head
                else '<p class="empty">Historische Revision. Unveränderlich. Bearbeitung nur am Head.</p>'
            )
            source = _public_source(bundle["source"])
            main = (
                "<h1>Revisionsevidenz</h1>"
                f"<p>{_esc(marker)} · {_esc(draft_id)} · Revision {_esc(rev)} von {_esc(loaded['head_revision'])}</p>"
                '<p class="actions">'
                f'<a href="{_esc(back_review)}">Zurück zu Review</a>'
                f'<a href="{_esc(back_versions)}">Zurück zum Vergleich</a>'
                + (back_suche or "")
                + "</p>"
                + editor
                + '<div class="evidence">'
                + '<section class="claims" aria-label="Gebundene Claims">'
                + "<h2>Claims dieser Revision</h2>"
                + f"<ul>{''.join(claims_html)}</ul>"
                + "</section>"
                + '<section aria-label="Quellausschnitt">'
                + "<h2>Gebundener Ausschnitt</h2>"
                + excerpt_html
                + "<details><summary>Herkunftsnachweis</summary>"
                + f"<p>locator {_esc(claim['locator'])}</p>"
                + f"<p>bytes {_esc(claim['byte_start'])}–{_esc(claim['byte_end_exclusive'])} exclusive end</p>"
                + _diag("source_sha256", claim["source_sha256"])
                + _diag("local_slice_proof_sha256", claim["local_slice_proof_sha256"])
                + f"<p>proof_scope {_esc(claim['proof_scope'])}</p>"
                + _diag("content_digest", loaded["content_digest"])
                + f"<p>source_id {_esc(loaded['source_id'])} · source_revision {_esc(source['local_source_revision'])}</p>"
                + "</details>"
                + f"<p>rights {_esc(source['rights_verification'])} · review {_esc(loaded['review_preview'])} · Modul {_esc(loaded['module_status'])} · "
                + f"Taxonomie {_esc(loaded['taxonomy_status'])} · {VALIDATION_INCOMPLETE} · Nicht semantisch bewertet.</p>"
                + "</section>"
                + '<section aria-label="Revisionsfeedback">'
                + "<h2>Feedback dieser Revision</h2>"
                + fb_html
                + "</section>"
                + "</div>"
            )
            return _shell("/evidenz", q, main, self._status_aside(source, loaded), notice)
        except AuthoringError as exc:
            return _denial_shell(exc.code)
        except (ValueError, OverflowError):
            return _denial_shell("EVIDENCE_SELECTOR_DENIED")

    def page_suche(self, query: dict[str, list[str]], notice: str = "") -> str:
        try:
            extra = set(query) - {"q", "art"}
            if extra:
                raise AuthoringError("SEARCH_SELECTOR_DENIED")
            q = _query_one(query, "q")
            art_raw = _query_one(query, "art").strip() or "alle"
            if len(q) > SUCHE_Q_MAX:
                raise AuthoringError("SEARCH_SELECTOR_DENIED")
            if art_raw not in SUCHE_ART:
                raise AuthoringError("SEARCH_FILTER_DENIED")
            pack = search_local(self.workspace, q, art_raw)
        except AuthoringError as exc:
            main = (
                "<h1>Suche und Triage</h1>"
                f'<p class="error" role="alert" id="suche-denied">{_esc(exc.code)}</p>'
                "<p>Keine Ersatzauswahl. Keine fiktiven Treffer.</p>"
                '<p id="suche-scanned">gescannt 0</p>'
            )
            return _shell("/suche", "", main, self._suche_status_aside(), exc.code)

        scan_count = int(pack.get("scanned") or 0)
        skip_count = int(pack.get("skipped") or 0)
        limited = bool(pack.get("limited"))
        scan_exhausted = bool(pack.get("scan_exhausted"))
        incomplete = bool(pack.get("incomplete") or scan_exhausted)
        result_rows = list(pack.get("results") or [])
        query_text = str(pack.get("q") or "")
        art_text = str(pack.get("art") or "alle")
        state = str(pack.get("state") or "NO_MATCH")

        def art_options(current: str) -> str:
            labels = {
                "alle": "Alle Arten",
                "quelle": "Quelle",
                "entwurf": "Entwurf",
                "claim": "Evidenz/Claim",
            }
            bits = []
            for key in ("alle", "quelle", "entwurf", "claim"):
                mark = " selected" if current == key else ""
                bits.append(f'<option value="{_esc(key)}"{mark}>{_esc(labels[key])}</option>')
            return "".join(bits)

        form = (
            '<form method="get" action="/suche" class="search-form" id="suche-form" role="search">'
            '<div class="field">'
            '<label for="suche-q">Suchbegriff</label>'
            f'<input id="suche-q" name="q" value="{_esc(query_text)}" maxlength="{SUCHE_Q_MAX}" '
            'autocomplete="off" enterkeyhint="search">'
            "</div>"
            '<div class="field field-art">'
            '<label for="suche-art">Objektart</label>'
            f'<select id="suche-art" name="art">{art_options(art_text)}</select>'
            "</div>"
            '<input type="submit" value="Suchen">'
            "</form>"
            '<p class="meta">Suchumfang: aktuelle Quellen und aktuelle Heads. Historische Revisionen nur über '
            "Versionen/Evidenz mit exakter Pinning. Kein semantisches Ranking.</p>"
        )
        cards = []
        for index, item in enumerate(result_rows):
            kind = item["kind"]
            kind_label = {"quelle": "Quelle", "entwurf": "Entwurf", "claim": "Claim"}[kind]
            rights = item.get("rights_verification") or "NOT_VERIFIED"
            review = item.get("review_preview") or ""
            state_bits = (
                f'<span class="state-unverified">Rechte {_esc(rights)}</span>'
                + (
                    f'<span class="state-blocked">Review {_esc(review)}</span>'
                    if review
                    else ""
                )
            )
            scope = f'<span class="scope">{_esc(item["scope"])}</span>'
            if kind == "quelle":
                body = (
                    f'<p class="meta">source_id {_esc(item["source_id"])}</p>'
                    + _diag("sha256", item["sha256"])
                    + f'<p class="meta">local_source_revision {_esc(item["local_source_revision"])}</p>'
                    + f'<p class="meta">attribution {_esc(item["attribution"])}</p>'
                    + '<p class="meta" data-draft-association="NOT_CHECKED">'
                    "Entwurfszuordnung nicht geprüft</p>"
                )
                rid = item["source_id"]
            elif kind == "entwurf":
                ev = "/evidenz?" + urlencode({
                    "draft": item["draft_id"],
                    "rev": str(item["revision"]),
                    "claim": "1",
                    "from": "suche",
                    "q": query_text,
                    "art": art_text,
                })
                ver = "/versionen?" + urlencode({
                    "draft": item["draft_id"],
                    "left": str(item["revision"]),
                    "right": str(item["revision"]),
                })
                body = (
                    f'<p class="meta">draft {_esc(item["draft_id"])} · Revision {_esc(item["revision"])} '
                    f'(Head {_esc(item["head_revision"])})</p>'
                    f'<p class="meta">title {_esc(item["title"])}</p>'
                    f'<p class="meta">source {_esc(item["source_id"])}</p>'
                    + _diag("source_sha256", item["source_sha256"])
                    + f'<p class="meta">validation {_esc(item["validation_status"])}</p>'
                    + '<p class="actions">'
                    + f'<a href="{_esc(ev)}" data-result-link="entwurf-evidenz">Evidenz dieser Revision</a> '
                    + f'<a href="{_esc(ver)}" data-result-link="entwurf-version">Version öffnen</a>'
                    + "</p>"
                )
                rid = item["draft_id"]
            else:
                ev = "/evidenz?" + urlencode({
                    "draft": item["draft_id"],
                    "rev": str(item["revision"]),
                    "claim": str(item["ordinal"]),
                    "from": "suche",
                    "q": query_text,
                    "art": art_text,
                })
                body = (
                    f'<p class="meta">draft {_esc(item["draft_id"])} · Revision {_esc(item["revision"])} '
                    f'· Claim {_esc(item["ordinal"])}</p>'
                    f'<p class="meta">label {_esc(item["label"])} · locator {_esc(item["locator"])}</p>'
                    + _diag("proof", item["proof"])
                    + _diag("source_sha256", item["source_sha256"])
                    + f'<p class="actions"><a href="{_esc(ev)}" data-result-link="claim" '
                    f'id="claim-hit-{_esc(item["draft_id"])}-{_esc(item["ordinal"])}">'
                    "Exakte Evidenz öffnen</a></p>"
                )
                rid = f'{item["draft_id"]}:{item["ordinal"]}'
            cards.append(
                f'<li data-result-kind="{_esc(kind)}" data-result-id="{_esc(rid)}" '
                f'data-result-index="{index}">'
                f'<p class="kind" aria-label="Objektart">{_esc(kind_label)}</p>'
                + scope
                + state_bits
                + body
                + "</li>"
            )

        scanned_line = f'<p id="suche-scanned">gescannt {scan_count}</p>'
        if state == "EMPTY_QUERY":
            status = (
                '<p class="empty" id="suche-empty">Leere Suche. Gib einen Begriff ein. '
                "Es wird kein Treffer substituiert.</p>"
                + scanned_line
            )
        elif state == "INCOMPLETE" or (not result_rows and incomplete):
            status = (
                f'<p class="empty" id="suche-incomplete">Scan unvollständig (Budget) für '
                f"„{_esc(query_text)}“. Kein vollständiges NO_MATCH.</p>"
                + scanned_line
                + (
                    f'<p id="suche-scan-exhausted">Scan-Budget erreicht vor allen Objekten.</p>'
                    if scan_exhausted
                    else ""
                )
            )
        elif state == "NO_MATCH":
            status = (
                f'<p class="empty" id="suche-no-match">Keine Treffer für „{_esc(query_text)}“. '
                "Vorhandene lokale Objekte bleiben unverändert.</p>"
                + scanned_line
            )
        else:
            status = (
                f'<p id="suche-count">Treffer {len(result_rows)}'
                + (f' · übersprungen inkonsistent {skip_count}' if skip_count else "")
                + "</p>"
                + scanned_line
                + (
                    '<p id="suche-result-truncated">Ergebnisliste begrenzt '
                    f"(max {SUCHE_RESULT_LIMIT}).</p>"
                    if limited
                    else ""
                )
                + (
                    '<p id="suche-scan-exhausted">Scan-Budget erreicht vor allen Objekten.</p>'
                    if scan_exhausted
                    else ""
                )
            )
        skipped_note = ""
        if skip_count and state != "EMPTY_QUERY":
            skipped_note = (
                f'<p class="error" id="suche-skipped">Teilweise Ablehnung: {_esc(skip_count)} '
                "inkonsistente Objekte ohne erfolgreichen Treffer.</p>"
            )
        main = (
            "<h1>Suche und Triage</h1>"
            + form
            + status
            + skipped_note
            + (f'<ul class="results" id="suche-results">{"".join(cards)}</ul>' if cards else "")
        )
        return _shell("/suche", query_text, main, self._suche_status_aside(), notice)

    def page_taxonomie(self, query: str, notice: str = "") -> str:
        all_drafts = list_drafts(self.workspace)
        drafts = filter_records(all_drafts, query)
        if not all_drafts:
            main = '<h1>Taxonomie</h1><p class="empty">Kein Entwurf. Es gibt keinen Katalog.</p>'
            return _shell("/taxonomie", query, main, self._status_aside(), notice)
        if not drafts:
            main = '<h1>Taxonomie</h1><p class="empty">Keine Treffer in lokalen Entwürfen. Vorhandene Entwürfe bleiben erhalten.</p>'
            return _shell("/taxonomie", query, main, self._status_aside(), notice)
        cards = []
        for item in drafts:
            content = item["content"]
            cards.append(
                "<li>"
                f"<p>draft {_esc(item['draft_id'])}</p>"
                f"<p>owning_module_ref {_esc(content['owning_module_ref'])} "
                f"({_esc(item['module_status'])})</p>"
                f"<p>taxonomy_version_ref {_esc(content['taxonomy_version_ref'])} "
                f"({_esc(item['taxonomy_status'])})</p>"
                "<p>LOCAL_DRAFT_UNRESOLVED_REQUIRED. Not admitted taxonomy.</p>"
                "</li>"
            )
        main = f'<h1>Taxonomie</h1><ul class="cards">{"".join(cards)}</ul>'
        source = next(
            (entry for entry in list_sources(self.workspace) if entry["source_id"] == drafts[0]["source_id"]),
            None,
        )
        return _shell("/taxonomie", query, main, self._status_aside(source, drafts[0]), notice)

    def parse_form(self, path: str, raw: str) -> dict[str, list[str]]:
        allowed = ALLOWED_POST.get(path)
        if allowed is None:
            raise AuthoringError("ROUTE_DENIED")
        if raw == "":
            raise AuthoringError("FORM_DENIED")
        fields: dict[str, str] = {}
        for pair in raw.split("&"):
            if "=" not in pair:
                raise AuthoringError("FORM_DENIED")
            key, _, value = pair.partition("=")
            key = unquote_plus(key)
            value = unquote_plus(value)
            if key in fields:
                raise AuthoringError("DUPLICATE_FIELD")
            fields[key] = value
        if set(fields) - allowed:
            raise AuthoringError("FORM_DENIED")
        return {key: [value] for key, value in fields.items()}

    def _body(self, fields: dict[str, list[str]]) -> dict[str, Any]:
        def one(name: str) -> str:
            return (fields.get(name) or [""])[0]
        steps = [line.strip() for line in one("steps").splitlines() if line.strip()]
        claims = []
        for index in range(1, 17):
            locator = one(f"loc{index}")
            label = one(f"lab{index}")
            if not locator and not label:
                continue
            if not locator or not label:
                raise AuthoringError("DRAFT_FIELDS")
            claims.append({"locator": locator, "label": label})
        if not claims:
            raise AuthoringError("DRAFT_FIELDS")
        return {
            "title": one("title"),
            "intended_use": one("intended_use"),
            "goal": one("goal"),
            "steps": steps,
            "owning_module_ref": one("owning_module_ref"),
            "taxonomy_version_ref": one("taxonomy_version_ref"),
            "safety_uncertainty_note": one("safety"),
            "claims": claims,
        }

    def mutate(self, path: str, fields: dict[str, list[str]]) -> tuple[str, str]:
        if not self._nonce_ok(fields):
            raise AuthoringError("NONCE_DENIED")
        if path == "/capture":
            pinned = REPO_ROOT / PINNED_FIXTURE
            try:
                payload = pinned.read_bytes()
            except OSError as exc:
                raise AuthoringError("SOURCE_HASH_MISMATCH") from exc
            if sha256_bytes(payload) != PINNED_SHA:
                raise AuthoringError("SOURCE_HASH_MISMATCH")
            result = capture_source(
                self.workspace, PINNED_FIXTURE, PINNED_SOURCE_ID, ATTRIBUTION,
                create_workspace=not _present(self.workspace),
            )
            return "/quellen", result.get("status", "CAPTURED")
        if path == "/create":
            if (fields.get("source_id") or [""])[0] != PINNED_SOURCE_ID:
                raise AuthoringError("FOREIGN_SOURCE_IDENTITY")
            created = create_draft(self.workspace, PINNED_SOURCE_ID, self._body(fields))
            return f"/review?draft={created['draft_id']}", "LOCAL_DRAFT"
        if path == "/edit":
            draft_id = (fields.get("draft_id") or [""])[0]
            parent_raw = (fields.get("expected_parent") or [""])[0]
            if not parent_raw.isdigit():
                raise AuthoringError("STALE_PARENT")
            prior = load_revision(self.workspace, draft_id)
            submitted = (fields.get("source_id") or [""])[0]
            if submitted != prior["source_id"] or submitted != PINNED_SOURCE_ID:
                raise AuthoringError("SOURCE_IDENTITY_MISMATCH")
            edited = edit_draft(self.workspace, draft_id, int(parent_raw), self._body(fields))
            return f"/review?draft={edited['draft_id']}", "LOCAL_DRAFT"
        if path == "/feedback":
            draft_id = (fields.get("draft_id") or [""])[0]
            rev_raw = (fields.get("revision") or [""])[0]
            if not rev_raw.isdigit():
                raise AuthoringError("FEEDBACK_REVISION_MISMATCH")
            add_feedback(self.workspace, draft_id, int(rev_raw), (fields.get("request") or [""])[0])
            return f"/review?draft={draft_id}", "RECORDED"
        if path == "/report":
            draft_id = (fields.get("draft_id") or [""])[0]
            rev_raw = (fields.get("revision") or [""])[0]
            revision = int(rev_raw) if rev_raw.isdigit() else None
            write_report(self.workspace, draft_id, revision, "studio-report.html")
            return f"/review?draft={draft_id}", "RENDERED"
        raise AuthoringError("ROUTE_DENIED")

    def render(self, path: str, query: dict[str, list[str]], notice: str = "") -> str:
        q = (query.get("q") or [""])[0]
        draft = (query.get("draft") or [""])[0]
        if path in ("/", "/quellen"):
            return self.page_quellen(q, notice, (query.get("first") or [""])[0], (query.get("last") or [""])[0])
        if path == "/protokolle":
            return self.page_protokolle(q, notice)
        if path == "/review":
            if len(query.get("rev", [])) > 1:
                return _shell("/review", q, '<h1>Review</h1><p class="error" role="alert">REVISION_DENIED</p>', self._status_aside(), "REVISION_DENIED")
            return self.page_review(q, draft, notice, query["rev"][0] if "rev" in query else None)
        if path == "/versionen":
            return self.page_versionen(
                q, draft, (query.get("left") or [""])[0], (query.get("right") or [""])[0], notice,
            )
        if path == "/evidenz":
            return self.page_evidenz(query, notice)
        if path == "/suche":
            return self.page_suche(query, notice)
        if path == "/taxonomie":
            return self.page_taxonomie(q, notice)
        raise AuthoringError("ROUTE_DENIED")


def _handler_for(studio: Studio):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args: Any) -> None:
            return

        def _send(self, code: int, body: str, content="text/html; charset=utf-8") -> None:
            data = body.encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", content)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Content-Security-Policy", CSP)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            if not studio._host_ok(self):
                self._send(403, _shell("/quellen", "", '<p class="error">HOST_DENIED</p>', "", "HOST_DENIED"))
                return
            parsed = urlparse(self.path)
            try:
                if parsed.path == "/evidenz":
                    query = _parse_evidenz_query(parsed.query)
                    page = studio.render(parsed.path, query)
                elif parsed.path == "/suche":
                    query = _parse_suche_query(parsed.query)
                    page = studio.render(parsed.path, query)
                else:
                    page = studio.render(parsed.path, parse_qs(parsed.query, keep_blank_values=(parsed.path == "/review")))
                self._send(200, page)
            except AuthoringError as exc:
                if parsed.path == "/evidenz":
                    self._send(400, _denial_shell(exc.code))
                    return
                if parsed.path == "/suche":
                    self._send(400, studio.render("/suche", {}, exc.code))
                    return
                self._send(400, studio.render("/quellen", {}, exc.code))
            except Exception:
                if parsed.path == "/evidenz":
                    self._send(400, _denial_shell("FAIL_CLOSED"))
                    return
                if parsed.path == "/suche":
                    self._send(400, studio.render("/suche", {}, "FAIL_CLOSED"))
                    return
                self._send(400, studio.render("/quellen", {}, "FAIL_CLOSED"))

        def do_POST(self) -> None:
            if not studio._host_ok(self):
                self._send(403, _shell("/quellen", "", '<p class="error">HOST_DENIED</p>', "", "HOST_DENIED"))
                return
            raw_len = self.headers.get("Content-Length") or "0"
            try:
                length = int(raw_len)
            except ValueError:
                self._send(400, studio.render("/quellen", {}, "FORM_DENIED"))
                return
            if length <= 0 or length > MAX_POST:
                self._send(400, studio.render("/quellen", {}, "INPUT_TOO_LARGE"))
                return
            blob = self.rfile.read(length)
            try:
                raw = blob.decode("utf-8")
            except UnicodeDecodeError:
                self._send(400, studio.render("/quellen", {}, "FORM_DENIED"))
                return
            parsed = urlparse(self.path)
            try:
                fields = studio.parse_form(parsed.path, raw)
                location, _status = studio.mutate(parsed.path, fields)
                self.send_response(303)
                self.send_header("Location", location)
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
            except AuthoringError as exc:
                self._send(400, studio.render("/quellen", {}, exc.code))
            except Exception:
                self._send(400, studio.render("/quellen", {}, "FAIL_CLOSED"))

        def do_PUT(self) -> None:
            self._send(405, studio.render("/quellen", {}, "METHOD_DENIED"))

    return Handler


def start_studio(workspace: str, port: int = 0) -> Studio:
    studio = Studio(workspace)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), _handler_for(studio))
    studio.httpd = httpd
    studio.port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return studio


def stop_studio(studio: Studio) -> None:
    if studio.httpd is not None:
        studio.httpd.shutdown()
        studio.httpd.server_close()


def _chrome() -> str | None:
    candidates = (
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    )
    for item in candidates:
        if item and Path(item).is_file():
            return item
    return None


def browser_capture(url: str, screenshot: Path | None, width: int, height: int) -> dict[str, Any]:
    browser = _chrome()
    if browser is None:
        return {"browser_smoke": "NOT_RUN", "reason": "BROWSER_UNAVAILABLE", "final_authority": "NOT_ADMITTED"}
    with tempfile.TemporaryDirectory(prefix="kdb-studio-smoke-") as raw:
        profile = Path(raw) / "profile"
        cmd = [
            browser, "--headless=new", "--disable-gpu", "--disable-background-networking",
            "--disable-sync", "--metrics-recording-only", "--force-device-scale-factor=1",
            f"--user-data-dir={profile}",
            f"--window-size={width},{height}", "--dump-dom", url,
        ]
        proc = subprocess.run(cmd, text=True, capture_output=True, timeout=30, check=False)
        if proc.returncode != 0 or not proc.stdout:
            return {"browser_smoke": "NOT_RUN", "reason": "BROWSER_SMOKE_NOT_VERIFIED", "final_authority": "NOT_ADMITTED"}
        shot = None
        if screenshot is not None:
            dest = Path(screenshot)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shot_cmd = [
                browser, "--headless=new", "--disable-gpu", "--disable-background-networking",
                "--disable-sync", "--metrics-recording-only", "--force-device-scale-factor=1",
                f"--user-data-dir={Path(raw) / 'shot'}",
                f"--screenshot={dest}", f"--window-size={width},{height}", url,
            ]
            shot_proc = subprocess.run(shot_cmd, capture_output=True, timeout=30, check=False)
            if shot_proc.returncode == 0 and dest.is_file():
                shot = str(dest)
        if BANNER not in proc.stdout or "NOT_ADMITTED" not in proc.stdout:
            raise AuthoringError("BROWSER_SMOKE_NOT_VERIFIED")
        return {
            "browser_smoke": "PASS",
            "screenshot": shot,
            "width": width,
            "final_authority": "NOT_ADMITTED",
            "dom": proc.stdout,
        }


def _ws_send(sock: socket.socket, payload: dict[str, Any]) -> None:
    data = json.dumps(payload).encode("utf-8")
    header = bytearray([0x81])
    length = len(data)
    mask = os.urandom(4)
    if length < 126:
        header.append(0x80 | length)
    elif length < 65536:
        header.append(0x80 | 126)
        header.extend(length.to_bytes(2, "big"))
    else:
        header.append(0x80 | 127)
        header.extend(length.to_bytes(8, "big"))
    header.extend(mask)
    sock.sendall(header + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))


def _ws_recv(sock: socket.socket) -> str:
    def read_exact(count: int) -> bytes:
        buf = b""
        while len(buf) < count:
            chunk = sock.recv(count - len(buf))
            if not chunk:
                raise AuthoringError("BROWSER_SMOKE_NOT_VERIFIED")
            buf += chunk
        return buf

    first = read_exact(2)
    opcode = first[0] & 0x0F
    length = first[1] & 0x7F
    if length == 126:
        length = int.from_bytes(read_exact(2), "big")
    elif length == 127:
        length = int.from_bytes(read_exact(8), "big")
    payload = read_exact(length)
    if opcode == 0x1:
        return payload.decode("utf-8")
    if opcode == 0x8:
        raise AuthoringError("BROWSER_SMOKE_NOT_VERIFIED")
    return ""


def _cdp_connect(ws_url: str) -> socket.socket:
    parsed = urlparse(ws_url)
    sock = socket.create_connection((parsed.hostname, parsed.port), timeout=10)
    key = base64.b64encode(os.urandom(16)).decode("ascii")
    path = parsed.path + (("?" + parsed.query) if parsed.query else "")
    sock.sendall(
        (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {parsed.hostname}:{parsed.port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        ).encode("ascii")
    )
    buf = b""
    while b"\r\n\r\n" not in buf:
        chunk = sock.recv(4096)
        if not chunk:
            raise AuthoringError("BROWSER_SMOKE_NOT_VERIFIED")
        buf += chunk
    if b"101" not in buf.split(b"\r\n", 1)[0]:
        raise AuthoringError("BROWSER_SMOKE_NOT_VERIFIED")
    return sock


def _cdp_call(sock: socket.socket, msg_id: int, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"id": msg_id, "method": method}
    if params:
        payload["params"] = params
    _ws_send(sock, payload)
    deadline = time.time() + 15
    while time.time() < deadline:
        raw = _ws_recv(sock)
        if not raw:
            continue
        message = json.loads(raw)
        if message.get("id") == msg_id:
            if "error" in message:
                raise AuthoringError("BROWSER_SMOKE_NOT_VERIFIED")
            return message.get("result") or {}
    raise AuthoringError("BROWSER_SMOKE_NOT_VERIFIED")


def browser_viewport(
    url: str,
    screenshot: Path | None,
    width: int,
    height: int,
    *,
    cdp_port: int = 0,
) -> dict[str, Any]:
    browser = _chrome()
    if browser is None:
        return {"browser_smoke": "NOT_RUN", "reason": "BROWSER_UNAVAILABLE", "final_authority": "NOT_ADMITTED"}
    proc = None
    sock = None
    raw = tempfile.mkdtemp(prefix="kdb-studio-cdp-", dir=os.environ.get("TMPDIR") or None)
    try:
        profile = Path(raw) / "profile"
        debug_port = int(cdp_port) if cdp_port else 0
        proc = subprocess.Popen(
            [
                browser, "--headless=new", "--disable-gpu", "--disable-background-networking",
                "--disable-sync", "--metrics-recording-only", "--force-device-scale-factor=1",
                f"--remote-debugging-port={debug_port}", "--remote-allow-origins=*",
                "--disk-cache-size=1048576",
                f"--user-data-dir={profile}", "about:blank",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        listening = ""
        deadline = time.time() + 10
        buf = b""
        while time.time() < deadline and proc.poll() is None:
            assert proc.stderr is not None
            ready, _, _ = select.select([proc.stderr], [], [], 0.2)
            if not ready:
                continue
            chunk = os.read(proc.stderr.fileno(), 256)
            if not chunk:
                continue
            buf += chunk
            match = re.search(br"DevTools listening on ws://127\.0\.0\.1:(\d+)\S*", buf)
            if match:
                listening = match.group(1).decode("ascii")
                break
        if not listening:
            return {"browser_smoke": "NOT_RUN", "reason": "BROWSER_SMOKE_NOT_VERIFIED", "final_authority": "NOT_ADMITTED"}
        dbg = int(listening)
        conn = http.client.HTTPConnection("127.0.0.1", dbg, timeout=5)
        pages = []
        for _ in range(10):
            conn.request("GET", "/json/list")
            pages = json.loads(conn.getresponse().read().decode("utf-8"))
            if any(item.get("type") == "page" and item.get("webSocketDebuggerUrl") for item in pages):
                break
            time.sleep(0.2)
        conn.close()
        page = next(
            (item for item in pages if item.get("type") == "page" and item.get("webSocketDebuggerUrl")),
            None,
        )
        if page is None:
            return {"browser_smoke": "NOT_RUN", "reason": "BROWSER_SMOKE_NOT_VERIFIED", "final_authority": "NOT_ADMITTED"}
        sock = _cdp_connect(page["webSocketDebuggerUrl"])
        _cdp_call(sock, 1, "Page.enable")
        _cdp_call(sock, 2, "Runtime.enable")
        _cdp_call(sock, 3, "Emulation.setDeviceMetricsOverride", {
            "width": width,
            "height": height,
            "deviceScaleFactor": 1,
            "mobile": width < 800,
            "screenWidth": width,
            "screenHeight": height,
        })
        _cdp_call(sock, 4, "Page.navigate", {"url": url})
        _cdp_call(sock, 5, "Runtime.evaluate", {
            "expression": (
                "new Promise((resolve) => {"
                "if (document.readyState === 'complete') resolve(true);"
                "else window.addEventListener('load', () => resolve(true), {once: true});"
                "})"
            ),
            "awaitPromise": True,
            "returnByValue": True,
        })
        evaluated = _cdp_call(sock, 6, "Runtime.evaluate", {
            "expression": (
                "JSON.stringify({inner: window.innerWidth, scroll: document.documentElement.scrollWidth,"
                " client: document.documentElement.clientWidth})"
            ),
            "returnByValue": True,
        })
        metrics = json.loads(evaluated.get("result", {}).get("value") or "{}")
        shot = None
        if screenshot is not None:
            captured = _cdp_call(sock, 7, "Page.captureScreenshot", {"format": "png"})
            dest = Path(screenshot)
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(base64.b64decode(captured["data"]))
            shot = str(dest)
        inner = int(metrics.get("inner") or 0)
        scroll = int(metrics.get("scroll") or 0)
        return {
            "browser_smoke": "PASS",
            "screenshot": shot,
            "width": width,
            "innerWidth": inner,
            "scrollWidth": scroll,
            "overflow": max(0, scroll - inner),
            "final_authority": "NOT_ADMITTED",
        }
    except Exception:
        return {"browser_smoke": "NOT_RUN", "reason": "BROWSER_SMOKE_NOT_VERIFIED", "final_authority": "NOT_ADMITTED"}
    finally:
        if sock is not None:
            try:
                sock.close()
            except OSError:
                pass
        if proc is not None:
            if proc.stderr is not None:
                try:
                    proc.stderr.close()
                except OSError:
                    pass
            proc.kill()
            try:
                proc.wait(timeout=5)
            except Exception:
                pass
        shutil.rmtree(raw, ignore_errors=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Local Knowledge Studio. Loopback only.")
    parser.add_argument("--workspace", required=True)
    parser.add_argument("--port", type=int, default=0)
    args = parser.parse_args(argv)
    studio = start_studio(args.workspace, args.port)
    sys.stdout.write(json.dumps({"url": studio.url(), "workspace": studio.workspace, "packet": PACKET}) + "\n")
    sys.stdout.flush()
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        stop_studio(studio)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
