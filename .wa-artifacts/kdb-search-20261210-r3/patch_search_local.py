#!/usr/bin/env python3
"""Bounded search_local splice for corrective repair r3."""
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
TARGET = ROOT / "services/kdb/offline_authoring_workbench.py"

NEW = r'''def _suche_href(q: str, art: str) -> str:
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


def _suche_enumerate_ids(folder: Path, id_re: re.Pattern[str], budget: int) -> tuple[list[str], bool]:
    """Bounded directory enumeration only. Does not validate or load objects."""
    if not folder.is_dir() or folder.is_symlink():
        return [], False
    if budget <= 0:
        for child in folder.iterdir():
            if child.is_symlink() or not child.is_dir():
                continue
            if id_re.fullmatch(child.name) is not None:
                return [], True
        return [], False
    names: list[str] = []
    more = False
    for child in sorted(folder.iterdir()):
        if child.is_symlink() or not child.is_dir():
            continue
        if id_re.fullmatch(child.name) is None:
            continue
        if len(names) >= budget:
            more = True
            break
        names.append(child.name)
    return names, more


def _suche_guard_source_payload(root: Path, source_id: str) -> None:
    payload = root / "sources" / source_id / "payload.bin"
    if payload.is_symlink():
        raise AuthoringError("SYMLINK_DENIED")
    if not payload.is_file():
        raise AuthoringError("SOURCE_NOT_FOUND")
    size = payload.stat().st_size
    if size == 0:
        raise AuthoringError("EMPTY_INPUT")
    if size > MAX_BYTES:
        raise AuthoringError("INPUT_TOO_LARGE")


def _suche_guard_draft_history(root: Path, draft_id: str) -> int:
    revisions = root / "drafts" / draft_id / "revisions"
    if revisions.is_symlink() or not revisions.is_dir():
        raise AuthoringError("SYMLINK_DENIED")
    count = 0
    for path in revisions.iterdir():
        if path.is_symlink():
            raise AuthoringError("SYMLINK_DENIED")
        if not path.is_file() or path.suffix != ".json":
            continue
        if not path.stem.isdigit():
            continue
        count += 1
        if count > SUCHE_HISTORY_LIMIT:
            raise AuthoringError("SEARCH_HISTORY_BUDGET")
    if count < 1:
        raise AuthoringError("DRAFT_NOT_FOUND")
    return count


def _suche_draft_source_ids(root: Path, draft_ids: list[str]) -> set[str]:
    """Cheap meta-only source_id index for has_draft. No history/payload load."""
    found: set[str] = set()
    for draft_id in draft_ids:
        meta_path = root / "drafts" / draft_id / "meta.json"
        if meta_path.is_symlink() or not meta_path.is_file():
            continue
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError, TypeError, ValueError):
            continue
        if not isinstance(meta, dict):
            continue
        source_id = meta.get("source_id")
        if isinstance(source_id, str) and SOURCE_ID_RE.fullmatch(source_id):
            found.add(source_id)
    return found


def search_local(workspace: str, query: str, art: str) -> dict[str, Any]:
    """Shared local Search & Triage over validated heads only. No new store.

    Scan budget applies before object validation/load. Does not call unbounded
    list_sources/list_drafts. History/payload helpers are guarded first.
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
    need_draft_names = want_draft or want_claim or want_source
    if need_draft_names:
        draft_ids, drafts_more = _suche_enumerate_ids(root / "drafts", DRAFT_ID_RE, remaining)
        remaining -= len(draft_ids)
        scan_exhausted = scan_exhausted or drafts_more
    draft_by_source = _suche_draft_source_ids(root, draft_ids) if want_source else set()

    if want_source:
        for source_id in source_ids:
            scanned += 1
            try:
                _suche_guard_source_payload(root, source_id)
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
                    "has_draft": source["source_id"] in draft_by_source,
                    "title": source["source_id"],
                    "sort": ("0", source["source_id"], "", "", ""),
                })
            except (AuthoringError, KeyError, TypeError, ValueError, OSError):
                skipped += 1

    if want_draft or want_claim:
        for draft_id in draft_ids:
            scanned += 1
            try:
                _suche_guard_draft_history(root, draft_id)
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
                            _suche_guard_draft_history(root, draft["draft_id"])
                            _suche_guard_source_payload(root, draft["source_id"])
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
'''

text = TARGET.read_text(encoding="utf-8")
start = text.find("def _suche_href")
end = text.find("\ndef span_preview")
if start < 0 or end < 0:
    raise SystemExit(f"anchors missing start={start} end={end}")
TARGET.write_text(text[:start] + NEW + text[end + 1 :], encoding="utf-8")
print("patched search_local", TARGET.stat().st_size)
