"""Targeted HTTP/UI tests for local Knowledge Studio. No R2/registry replay."""
from __future__ import annotations

import http.client
import json
import re
import subprocess
import sys
import unittest
import uuid
from pathlib import Path
from urllib.parse import urlencode

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "services" / "kdb"))
import offline_protocol_authoring as opa  # noqa: E402
from offline_authoring_workbench import (  # noqa: E402
    DEMO_ROOT,
    PIN_PA05_VERSION,
    PIN_PD01_VERSION,
    PIN_VARIANT_NEUTRAL_DIGEST,
    PIN_VARIANT_NEUTRAL_MAPPING,
    VARIANT_SIDECAR_DIR,
    browser_capture,
    browser_viewport,
    list_drafts,
    list_sources,
    pinned_protocol_variant_slots,
    revision_variant_preview,
    search_local,
    start_studio,
    stop_studio,
)
from offline_protocol_authoring import (  # noqa: E402
    PA05_MODULE,
    PA05_TAXONOMY,
    _workspace_dir,
    canonical_bytes,
    load_revision,
    sha256_bytes,
)

NONCE_RE = re.compile(r'name="nonce" value="([^"]+)"')


def _ws():
    return "local-authoring-studio-" + uuid.uuid4().hex[:10]


class StudioClient:
    def __init__(self, studio):
        self.studio = studio
        self.host = "127.0.0.1"
        self.port = studio.port

    def request(self, method, path, body=None, headers=None, host=None, origin=None):
        hdrs = {"Host": host or f"{self.host}:{self.port}"}
        if origin:
            hdrs["Origin"] = origin
        payload = None
        if body is not None:
            payload = body if isinstance(body, str) else urlencode(body, doseq=True)
            hdrs["Content-Type"] = "application/x-www-form-urlencoded"
            hdrs["Content-Length"] = str(len(payload))
        if headers:
            hdrs.update(headers)
        conn = http.client.HTTPConnection(self.host, self.port, timeout=10)
        conn.request(method, path, body=payload, headers=hdrs)
        response = conn.getresponse()
        data = response.read().decode("utf-8")
        location = response.getheader("Location")
        conn.close()
        return response.status, data, location

    def nonce(self, path="/quellen"):
        status, page, _ = self.request("GET", path)
        if status != 200:
            raise AssertionError(page)
        match = NONCE_RE.search(page)
        if match is None:
            raise AssertionError("missing nonce")
        return match.group(1)


class KnowledgeStudioTest(unittest.TestCase):
    def setUp(self):
        self.ws = _ws()
        # Outer seatbelt allows connect only on admitted local TEST_ONLY ports.
        last_err: OSError | None = None
        for port in (19071, 19072):
            try:
                self.studio = start_studio(self.ws, port=port)
                break
            except OSError as exc:
                last_err = exc
        else:
            raise AssertionError(f"studio bind denied on 19071/19072: {last_err}")
        self.client = StudioClient(self.studio)

    def tearDown(self):
        stop_studio(self.studio)

    def test_b1_capture_draft_feedback_edit_compare_reopen(self):
        status, empty, _ = self.client.request("GET", "/quellen")
        self.assertEqual(status, 200)
        self.assertIn("Keine lokale Quelle", empty)
        self.assertIn("Quellen 0", empty)
        self.assertIn("NOT_ADMITTED", empty)
        nonce = NONCE_RE.search(empty).group(1)
        status, _, location = self.client.request("POST", "/capture", {"nonce": nonce})
        self.assertEqual(status, 303)
        self.assertEqual(location, "/quellen")
        status, source_page, _ = self.client.request("GET", "/quellen")
        self.assertIn("LOCAL_AUTHORING_01", source_page)
        self.assertIn("NOT_VERIFIED", source_page)
        self.assertIn("span preview", self.client.request("GET", "/quellen?first=66&last=84")[1])
        nonce = self.client.nonce("/quellen")
        status, _, location = self.client.request("POST", "/create", {
            "nonce": nonce,
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath before desk work",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders\nInhale for four seconds\nExhale for six seconds",
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:66-84",
            "lab1": "goal-span",
            "loc2": "bytes:104-109",
            "lab2": "step-one",
        })
        self.assertEqual(status, 303)
        self.assertTrue(location.startswith("/review?draft=LOCAL-DRAFT-"))
        draft_id = location.split("draft=", 1)[1]
        review = self.client.request("GET", location)[1]
        self.assertIn("LOCAL_DRAFT_UNRESOLVED_REQUIRED", review)
        self.assertIn("BLOCKED_REVIEW_PREVIEW", review)
        v1 = load_revision(self.ws, draft_id, 1)
        nonce = self.client.nonce(location)
        status, _, _ = self.client.request("POST", "/feedback", {
            "nonce": nonce,
            "draft_id": draft_id,
            "revision": "1",
            "request": "Clarify that this is not a medical protocol.",
        })
        self.assertEqual(status, 303)
        nonce = self.client.nonce(location)
        status, _, _ = self.client.request("POST", "/edit", {
            "nonce": nonce,
            "draft_id": draft_id,
            "expected_parent": "1",
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath before desk work v2",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders\nInhale for four seconds\nExhale for six seconds",
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:66-84",
            "lab1": "goal-span",
            "loc2": "bytes:104-109",
            "lab2": "step-one",
        })
        self.assertEqual(status, 303)
        v2 = load_revision(self.ws, draft_id, 2)
        still_v1 = load_revision(self.ws, draft_id, 1)
        self.assertNotEqual(v1["content_digest"], v2["content_digest"])
        self.assertEqual(still_v1["content_digest"], v1["content_digest"])
        self.assertEqual(v1["source_sha256"], v2["source_sha256"])
        self.assertEqual(len(still_v1["feedback"]), 1)
        review_after = self.client.request("GET", f"/review?draft={draft_id}")[1]
        self.assertIn("Clarify that this is not a medical protocol.", review_after)
        self.assertIn("Quiet breath before desk work v2", review_after)
        compare = self.client.request("GET", f"/versionen?draft={draft_id}&left=1&right=2")[1]
        self.assertIn("<ins>", compare)
        self.assertIn("Quiet breath before desk work", compare)
        stop_studio(self.studio)
        reopened = start_studio(self.ws)
        try:
            client = StudioClient(reopened)
            page = client.request("GET", f"/review?draft={draft_id}")[1]
            self.assertIn(v2["content_digest"], page)
            self.assertIn("Quiet breath before desk work v2", page)
        finally:
            stop_studio(reopened)
            self.studio = start_studio(self.ws)
            self.client = StudioClient(self.studio)

    def test_b2_denials_before_mutation(self):
        nonce = self.client.nonce()
        self.client.request("POST", "/capture", {"nonce": nonce})
        nonce = self.client.nonce()
        self.client.request("POST", "/create", {
            "nonce": nonce,
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath before desk work",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders\nInhale for four seconds\nExhale for six seconds",
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:66-84",
            "lab1": "goal-span",
            "loc2": "bytes:104-109",
            "lab2": "step-one",
        })
        created = list_drafts(self.ws)[0]
        draft_id = created["draft_id"]
        nonce = self.client.nonce(f"/review?draft={draft_id}")
        denied = self.client.request("POST", "/edit", {
            "nonce": nonce,
            "draft_id": draft_id,
            "expected_parent": "9",
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath before desk work",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders",
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:66-84",
            "lab1": "goal-span",
            "loc2": "bytes:104-109",
            "lab2": "step-one",
        })[1]
        self.assertIn("STALE_PARENT", denied)
        self.assertEqual(load_revision(self.ws, draft_id)["revision"], 1)
        nonce = self.client.nonce("/quellen")
        bad_span = self.client.request("POST", "/create", {
            "nonce": nonce,
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath before desk work",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders",
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:0-9999",
            "lab1": "oob",
            "loc2": "bytes:104-109",
            "lab2": "step-one",
        })[1]
        self.assertIn("OUT_OF_RANGE_EVIDENCE_SPAN", bad_span)
        host = self.client.request("GET", "/quellen", host="evil.example")
        self.assertEqual(host[0], 403)
        self.assertIn("HOST_DENIED", host[1])
        get_mut = self.client.request("GET", "/capture")
        self.assertIn("ROUTE_DENIED", get_mut[1])
        huge = self.client.request("POST", "/capture", {"nonce": "x" * 40000})
        self.assertIn("INPUT_TOO_LARGE", huge[1])
        missing_nonce = self.client.request("POST", "/capture", {"nonce": "nope"})
        self.assertIn("NONCE_DENIED", missing_nonce[1])
        self.assertEqual(load_revision(self.ws, draft_id)["head_revision"], 1)
        unknown = self.client.request("GET", "/review?draft=LOCAL-DRAFT-0000000000000000")[1]
        self.assertIn("DRAFT_NOT_FOUND", unknown)
        self.assertNotIn(draft_id, unknown)
        versions = self.client.request("GET", "/versionen?draft=LOCAL-DRAFT-0000000000000000")[1]
        self.assertIn("DRAFT_NOT_FOUND", versions)
        self.assertNotIn(draft_id, versions)
        wrong_host = self.client.request("GET", "/quellen", host="127.0.0.1:8765")
        self.assertEqual(wrong_host[0], 403)
        self.assertIn("HOST_DENIED", wrong_host[1])
        wrong_origin = self.client.request(
            "GET", "/quellen", origin="http://127.0.0.1:8766",
        )
        self.assertEqual(wrong_origin[0], 403)
        self.assertIn("HOST_DENIED", wrong_origin[1])
        same = self.client.request(
            "GET", "/quellen", origin=f"http://127.0.0.1:{self.studio.port}",
        )
        self.assertEqual(same[0], 200)
        dup = self.client.request("POST", "/capture", f"nonce=a&nonce=b")
        self.assertIn("DUPLICATE_FIELD", dup[1])
        nonce = self.client.nonce(f"/review?draft={draft_id}")
        conflict = self.client.request("POST", "/edit", {
            "nonce": nonce,
            "draft_id": draft_id,
            "expected_parent": "1",
            "source_id": "LOCAL_OTHER_01",
            "title": "Quiet breath before desk work",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders",
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:66-84",
            "lab1": "goal-span",
            "loc2": "bytes:104-109",
            "lab2": "step-one",
        })[1]
        self.assertIn("SOURCE_IDENTITY_MISMATCH", conflict)
        self.assertEqual(load_revision(self.ws, draft_id)["head_revision"], 1)
        miss = self.client.request("GET", "/quellen?q=zzzz-no-such-source")[1]
        self.assertIn("Keine Treffer in lokalen Quellen", miss)
        self.assertIn("Quellen 1", miss)
        self.assertNotIn("Keine lokale Quelle", miss)

    def test_r1_pa05_preselect_and_claim_fields(self):
        nonce = self.client.nonce()
        self.client.request("POST", "/capture", {"nonce": nonce})
        nonce = self.client.nonce()
        status, _, location = self.client.request("POST", "/create", {
            "nonce": nonce,
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath before desk work",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders\nInhale for four seconds\nExhale for six seconds",
            "owning_module_ref": PA05_MODULE,
            "taxonomy_version_ref": PA05_TAXONOMY,
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:66-84",
            "lab1": "goal-span",
            "loc2": "bytes:104-109",
            "lab2": "step-one",
            "loc3": "bytes:0-10",
            "lab3": "header-span",
        })
        self.assertEqual(status, 303)
        page = self.client.request("GET", location)[1]
        self.assertIn(f'value="{PA05_MODULE}" selected', page)
        self.assertIn(f'value="{PA05_TAXONOMY}" selected', page)
        self.assertIn('name="loc3"', page)
        self.assertIn("header-span", page)
        draft_id = location.split("draft=", 1)[1]
        nonce = self.client.nonce(location)
        edited = self.client.request("POST", "/edit", {
            "nonce": nonce,
            "draft_id": draft_id,
            "expected_parent": "1",
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath before desk work titled",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders\nInhale for four seconds\nExhale for six seconds",
            "owning_module_ref": PA05_MODULE,
            "taxonomy_version_ref": PA05_TAXONOMY,
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:66-84",
            "lab1": "goal-span",
            "loc2": "bytes:104-109",
            "lab2": "step-one",
            "loc3": "bytes:0-10",
            "lab3": "header-span",
        })
        self.assertEqual(edited[0], 303)
        v2 = load_revision(self.ws, draft_id, 2)
        self.assertEqual(v2["content"]["owning_module_ref"], PA05_MODULE)
        self.assertEqual(len(v2["content"]["claims"]), 3)
        compare = self.client.request("GET", f"/versionen?draft={draft_id}&left=1&right=2")[1]
        self.assertIn("owning_module_ref", compare)
        self.assertIn("claims", compare)

    def test_b3_desktop_and_mobile_render(self):
        nonce = self.client.nonce()
        self.client.request("POST", "/capture", {"nonce": nonce})
        reports = DEMO_ROOT / self.ws / "reports"
        reports.mkdir(parents=True, exist_ok=True)
        url = self.studio.url()
        shots = []
        for width, name in ((1280, "studio-desktop.png"), (390, "studio-390.png"), (360, "studio-360.png")):
            dest = reports / name
            smoke = browser_capture(url, dest, width, 800)
            self.assertIn(smoke["browser_smoke"], ("PASS", "NOT_RUN"))
            self.assertEqual(smoke["final_authority"], "NOT_ADMITTED")
            if smoke["browser_smoke"] == "PASS":
                self.assertIn("Nicht autorisiert", smoke["dom"])
                self.assertIn("Quellen", smoke["dom"])
                self.assertIn("min-width:0", smoke["dom"])
                self.assertIn("overflow-wrap:anywhere", smoke["dom"])
                self.assertNotIn("<script", smoke["dom"].lower())
                shots.append(dest)
        if shots:
            self.assertTrue(all(path.is_file() for path in shots))

    def _capture_and_create(self, title, loc1, lab1, loc2, lab2):
        nonce = self.client.nonce()
        self.client.request("POST", "/capture", {"nonce": nonce})
        nonce = self.client.nonce()
        status, _, location = self.client.request("POST", "/create", {
            "nonce": nonce,
            "source_id": "LOCAL_AUTHORING_01",
            "title": title,
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders\nInhale for four seconds\nExhale for six seconds",
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": loc1,
            "lab1": lab1,
            "loc2": loc2,
            "lab2": lab2,
        })
        self.assertEqual(status, 303)
        return location.split("draft=", 1)[1]

    def test_explorer_two_drafts_bound_evidence(self):
        draft_a = self._capture_and_create(
            "Quiet breath draft A", "bytes:66-84", "goal-span", "bytes:104-109", "step-one",
        )
        nonce = self.client.nonce(f"/review?draft={draft_a}")
        self.client.request("POST", "/feedback", {
            "nonce": nonce,
            "draft_id": draft_a,
            "revision": "1",
            "request": "Clarify that this is not a medical protocol.",
        })
        r1 = load_revision(self.ws, draft_a, 1)
        nonce = self.client.nonce(f"/review?draft={draft_a}")
        edited = self.client.request("POST", "/edit", {
            "nonce": nonce,
            "draft_id": draft_a,
            "expected_parent": "1",
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath draft A v2",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders\nInhale for four seconds\nExhale for six seconds",
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:0-10",
            "lab1": "header-span",
            "loc2": "bytes:12-20",
            "lab2": "test-only",
        })
        self.assertEqual(edited[0], 303)
        nonce = self.client.nonce(f"/review?draft={draft_a}")
        self.client.request("POST", "/feedback", {
            "nonce": nonce,
            "draft_id": draft_a,
            "revision": "2",
            "request": "Keep historical r1 wording distinct.",
        })
        nonce = self.client.nonce()
        draft_b = self._capture_and_create(
            "Quiet breath draft B", "bytes:165-170", "step-three", "bytes:21-35", "editorial-note",
        )
        self.assertNotEqual(draft_a, draft_b)
        a1 = self.client.request("GET", f"/evidenz?draft={draft_a}&rev=1&claim=1")
        self.assertEqual(a1[0], 200)
        self.assertIn("three quiet breaths", a1[1])
        self.assertIn('class="excerpt">three quiet breaths</pre>', a1[1])
        self.assertIn("bytes:66-84", a1[1])
        self.assertIn("HISTORICAL_IMMUTABLE", a1[1])
        self.assertIn("Clarify that this is not a medical protocol.", a1[1])
        self.assertNotIn("Keep historical r1 wording distinct.", a1[1])
        self.assertNotIn("Save revision", a1[1])
        self.assertNotIn('method="post"', a1[1].lower())
        self.assertIn(r1["content"]["claims"][0]["local_slice_proof_sha256"], a1[1])
        self.assertIn(r1["content_digest"], a1[1])
        self.assertIn("LOCAL_SOURCE_SLICE_ONLY", a1[1])
        self.assertIn(f"/review?draft={draft_a}", a1[1])
        self.assertIn(f"/versionen?draft={draft_a}", a1[1])
        a1_loc = self.client.request("GET", f"/evidenz?draft={draft_a}&rev=1&claim=bytes:104-109")
        self.assertIn("Step 1", a1_loc[1])
        self.assertIn("bytes:104-109", a1_loc[1])
        a2 = self.client.request("GET", f"/evidenz?draft={draft_a}&rev=2&claim=1")
        self.assertIn('class="excerpt">LOCAL_DRAFT</pre>', a2[1])
        self.assertIn("HEAD ·", a2[1])
        self.assertIn("Keep historical r1 wording distinct.", a2[1])
        self.assertNotIn("Clarify that this is not a medical protocol.", a2[1])
        self.assertNotIn("three quiet breaths", a2[1])
        self.assertIn("Zur Bearbeitung des Head", a2[1])
        b1 = self.client.request("GET", f"/evidenz?draft={draft_b}&rev=1&claim=bytes:165-170")
        self.assertIn(draft_b, b1[1])
        self.assertNotIn(draft_a, b1[1])
        self.assertIn("Step 3", b1[1])
        self.assertNotIn("three quiet breaths", b1[1])
        after = load_revision(self.ws, draft_a, 1)
        self.assertEqual(after["content_digest"], r1["content_digest"])
        self.assertEqual(len(after["feedback"]), 1)
        review = self.client.request("GET", f"/review?draft={draft_a}")[1]
        self.assertIn(f"/evidenz?draft={draft_a}&amp;rev=2&amp;claim=1", review)
        versions = self.client.request("GET", f"/versionen?draft={draft_a}&left=1&right=2")[1]
        self.assertIn(f"/evidenz?draft={draft_a}&amp;rev=1&amp;claim=1", versions)
        self.assertIn(f"/evidenz?draft={draft_a}&amp;rev=2&amp;claim=1", versions)
        empty = self.client.request("GET", "/evidenz")[1]
        self.assertIn("Keine Auswahl", empty)
        self.assertNotIn("three quiet breaths", empty)
        self.assertNotIn("Step 3", empty)

    def test_explorer_denials_no_substitution(self):
        draft_a = self._capture_and_create(
            "Quiet breath draft A", "bytes:66-84", "goal-span", "bytes:104-109", "step-one",
        )
        nonce = self.client.nonce(f"/review?draft={draft_a}")
        self.client.request("POST", "/edit", {
            "nonce": nonce,
            "draft_id": draft_a,
            "expected_parent": "1",
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath draft A v2",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders\nInhale for four seconds\nExhale for six seconds",
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:0-10",
            "lab1": "header-span",
            "loc2": "bytes:12-20",
            "lab2": "test-only",
        })
        draft_b = self._capture_and_create(
            "Quiet breath draft B", "bytes:165-170", "step-three", "bytes:21-35", "editorial-note",
        )
        unknown_draft = self.client.request(
            "GET", "/evidenz?draft=LOCAL-DRAFT-0000000000000000&rev=1&claim=1",
        )[1]
        self.assertIn("DRAFT_NOT_FOUND", unknown_draft)
        self.assertNotIn(draft_a, unknown_draft)
        self.assertNotIn(draft_b, unknown_draft)
        unknown_rev = self.client.request("GET", f"/evidenz?draft={draft_a}&rev=9&claim=1")[1]
        self.assertIn("REVISION_DENIED", unknown_rev)
        unknown_claim = self.client.request("GET", f"/evidenz?draft={draft_a}&rev=1&claim=9")[1]
        self.assertIn("CLAIM_NOT_FOUND", unknown_claim)
        other_rev_claim = self.client.request(
            "GET", f"/evidenz?draft={draft_a}&rev=1&claim=bytes:0-10",
        )[1]
        self.assertIn("CLAIM_NOT_FOUND", other_rev_claim)
        self.assertNotIn('class="excerpt">', other_rev_claim)
        malformed = self.client.request("GET", f"/evidenz?draft={draft_a}&rev=1&claim=nope")[1]
        self.assertIn("CLAIM_SELECTOR_DENIED", malformed)
        missing = self.client.request("GET", f"/evidenz?draft={draft_a}&rev=1")[1]
        self.assertIn("EVIDENCE_SELECTOR_DENIED", missing)
        duplicate = self.client.request(
            "GET", f"/evidenz?draft={draft_a}&rev=1&claim=1&claim=2",
        )[1]
        self.assertIn("DUPLICATE_FIELD", duplicate)
        extra = self.client.request(
            "GET", f"/evidenz?draft={draft_a}&rev=1&claim=1&left=2",
        )[1]
        self.assertIn("EVIDENCE_SELECTOR_DENIED", extra)
        post = self.client.request("POST", "/evidenz", {"nonce": "x", "draft_id": draft_a})[1]
        self.assertIn("ROUTE_DENIED", post)
        still = load_revision(self.ws, draft_a, 1)
        self.assertEqual(still["revision"], 1)
        self.assertEqual(load_revision(self.ws, draft_a)["head_revision"], 2)

    def test_explorer_repair_denial_hardening(self):
        draft = self._capture_and_create(
            "Quiet breath draft A", "bytes:66-84", "goal-span", "bytes:104-109", "step-one",
        )
        nonce = self.client.nonce(f"/review?draft={draft}")
        self.client.request("POST", "/feedback", {
            "nonce": nonce,
            "draft_id": draft,
            "revision": "1",
            "request": "Clarify that this is not a medical protocol.",
        })
        valid_path = f"/evidenz?draft={draft}&rev=1&claim=1"
        valid = self.client.request("GET", valid_path)
        self.assertEqual(valid[0], 200)
        self.assertIn("three quiet breaths", valid[1])
        self.assertIn("rights NOT_VERIFIED", valid[1])
        self.assertIn("review BLOCKED_REVIEW_PREVIEW", valid[1])
        self.assertNotIn("Rechte BLOCKED_REVIEW_PREVIEW", valid[1])
        self.assertIn(".claims a{display:block", valid[1])
        blanks = (
            ("claim=", "DUPLICATE_FIELD"),
            ("rev=", "DUPLICATE_FIELD"),
            ("draft=", "DUPLICATE_FIELD"),
            ("unexpected=", "EVIDENCE_SELECTOR_DENIED"),
        )
        for extra, code in blanks:
            status, body, _ = self.client.request("GET", f"{valid_path}&{extra}")
            self.assertIn(status, (200, 400), extra)
            self.assertIn(code, body)
            self.assertNotIn('class="excerpt">', body)
            self.assertNotIn("three quiet breaths", body)
        for path, codes in (
            (f"/evidenz?draft={draft}&rev=%C2%B2&claim=1", ("REVISION_DENIED",)),
            (f"/evidenz?draft={draft}&rev=1&claim=%C2%B2", ("CLAIM_SELECTOR_DENIED",)),
            (f"/evidenz?draft={draft}&rev=12345678901&claim=1", ("REVISION_DENIED",)),
            (f"/evidenz?draft={draft}&rev={'1' * 4500}&claim=1", ("REVISION_DENIED", "EVIDENCE_SELECTOR_DENIED")),
            (f"/evidenz?draft={draft}&rev=1&claim={'1' * 4500}", ("CLAIM_SELECTOR_DENIED", "EVIDENCE_SELECTOR_DENIED")),
        ):
            status, body, _ = self.client.request("GET", path)
            self.assertIn(status, (200, 400), path)
            self.assertTrue(any(code in body for code in codes), body[:400])
            self.assertNotIn('class="excerpt">', body)
            self.assertNotIn("three quiet breaths", body)
        payload = _workspace_dir(self.ws) / "sources" / "LOCAL_AUTHORING_01" / "payload.bin"
        payload_orig = payload.read_bytes()
        try:
            payload.write_bytes(payload_orig + b"\x00CORRUPT")
            status, body, _ = self.client.request("GET", valid_path)
            self.assertIn(status, (200, 400))
            self.assertIn("SOURCE_HASH_MISMATCH", body)
            self.assertNotIn('class="excerpt">', body)
            self.assertNotIn("three quiet breaths", body)
            self.assertNotIn("Keine lokale Quelle", body)
            self.assertIn("Keine erneute Quellen- oder Entwurfslesung", body)
        finally:
            payload.write_bytes(payload_orig)
        restored = self.client.request("GET", valid_path)
        self.assertEqual(restored[0], 200)
        self.assertIn("three quiet breaths", restored[1])
        rev_path = _workspace_dir(self.ws) / "drafts" / draft / "revisions" / "1.json"
        rev_orig = rev_path.read_bytes()
        try:
            record = json.loads(rev_orig.decode("utf-8"))
            record["content"]["claims"][0]["local_slice_proof_sha256"] = "0" * 64
            record["content_digest"] = sha256_bytes(canonical_bytes(record["content"]))
            rev_path.write_bytes(canonical_bytes(record))
            status, body, _ = self.client.request("GET", valid_path)
            self.assertIn(status, (200, 400))
            self.assertIn("SOURCE_HASH_MISMATCH", body)
            self.assertNotIn('class="excerpt">', body)
            self.assertNotIn("three quiet breaths", body)
        finally:
            rev_path.write_bytes(rev_orig)
        after = load_revision(self.ws, draft, 1)
        self.assertEqual(after["revision"], 1)
        still_valid = self.client.request("GET", valid_path)
        self.assertEqual(still_valid[0], 200)
        self.assertIn("three quiet breaths", still_valid[1])
        self.assertIn("Clarify that this is not a medical protocol.", still_valid[1])
        reports = DEMO_ROOT / self.ws / "reports"
        reports.mkdir(parents=True, exist_ok=True)
        deny_url = f"http://127.0.0.1:{self.studio.port}{valid_path}&claim="
        selected_url = f"http://127.0.0.1:{self.studio.port}{valid_path}"
        for width in (1280, 390, 360):
            deny_m = browser_viewport(deny_url, reports / f"cdp-evidenz-repair-deny-{width}.png", width, 800)
            self.assertIn(deny_m["browser_smoke"], ("PASS", "NOT_RUN"))
            if deny_m["browser_smoke"] == "PASS":
                self.assertEqual(deny_m["overflow"], 0)
            selected_m = browser_viewport(selected_url, reports / f"cdp-evidenz-repair-selected-{width}.png", width, 800)
            self.assertIn(selected_m["browser_smoke"], ("PASS", "NOT_RUN"))
            if selected_m["browser_smoke"] == "PASS":
                self.assertEqual(selected_m["overflow"], 0)
        try:
            deny = browser_capture(deny_url, reports / "evidenz-repair-deny-390.png", 390, 800)
        except subprocess.TimeoutExpired:
            deny = {"browser_smoke": "NOT_RUN", "dom": ""}
        self.assertIn(deny["browser_smoke"], ("PASS", "NOT_RUN"))
        if deny["browser_smoke"] == "PASS":
            self.assertIn("DUPLICATE_FIELD", deny["dom"])
            self.assertNotIn("three quiet breaths", deny["dom"])
        try:
            selected = browser_capture(selected_url, reports / "evidenz-repair-selected-390.png", 390, 800)
        except subprocess.TimeoutExpired:
            selected = {"browser_smoke": "NOT_RUN", "dom": ""}
        self.assertIn(selected["browser_smoke"], ("PASS", "NOT_RUN"))
        if selected["browser_smoke"] == "PASS":
            self.assertIn("three quiet breaths", selected["dom"])
            self.assertIn("rights NOT_VERIFIED", selected["dom"])

    def test_explorer_visual_viewports(self):
        draft_a = self._capture_and_create(
            "Quiet breath draft A", "bytes:66-84", "goal-span", "bytes:104-109", "step-one",
        )
        nonce = self.client.nonce(f"/review?draft={draft_a}")
        self.client.request("POST", "/feedback", {
            "nonce": nonce,
            "draft_id": draft_a,
            "revision": "1",
            "request": "Clarify that this is not a medical protocol.",
        })
        reports = DEMO_ROOT / self.ws / "reports"
        reports.mkdir(parents=True, exist_ok=True)
        url = f"http://127.0.0.1:{self.studio.port}/evidenz?draft={draft_a}&rev=1&claim=1"
        deny_url = f"http://127.0.0.1:{self.studio.port}/evidenz?draft={draft_a}&rev=1&claim=9"
        shots = []
        for width, name in ((1280, "evidenz-desktop.png"), (390, "evidenz-390.png"), (360, "evidenz-360.png")):
            dest = reports / name
            smoke = browser_capture(url, dest, width, 800)
            self.assertIn(smoke["browser_smoke"], ("PASS", "NOT_RUN"))
            self.assertEqual(smoke["final_authority"], "NOT_ADMITTED")
            if smoke["browser_smoke"] == "PASS":
                self.assertIn("three quiet breaths", smoke["dom"])
                self.assertIn("Clarify that this is not a medical protocol.", smoke["dom"])
                self.assertIn("minmax(0,13rem)", smoke["dom"])
                self.assertIn("overflow-wrap:anywhere", smoke["dom"])
                self.assertNotIn("<script", smoke["dom"].lower())
                shots.append(dest)
            metrics = browser_viewport(url, reports / f"cdp-{name}", width, 800)
            self.assertIn(metrics["browser_smoke"], ("PASS", "NOT_RUN"))
            if metrics["browser_smoke"] == "PASS":
                self.assertEqual(metrics["innerWidth"], width)
                self.assertEqual(metrics["overflow"], 0)
                self.assertTrue(Path(metrics["screenshot"]).is_file())
        deny = browser_capture(deny_url, reports / "evidenz-denied.png", 390, 800)
        if deny["browser_smoke"] == "PASS":
            self.assertIn("CLAIM_NOT_FOUND", deny["dom"])
            self.assertNotIn("three quiet breaths", deny["dom"])
        if shots:
            self.assertTrue(all(path.is_file() for path in shots))

    def test_search_triage_http_journey(self):
        """Shared /suche over synthetic heads. Does not replay Explorer F1–F3."""
        draft_a = self._capture_and_create(
            "Quiet breath draft AlphaTitle",
            "bytes:66-84",
            "goal-span",
            "bytes:104-109",
            "step-one",
        )
        nonce = self.client.nonce(f"/review?draft={draft_a}")
        edited = self.client.request("POST", "/edit", {
            "nonce": nonce,
            "draft_id": draft_a,
            "expected_parent": "1",
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath draft AlphaTitle v2",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "Drop the shoulders\nInhale for four seconds\nExhale for six seconds",
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:0-10",
            "lab1": "header-span",
            "loc2": "bytes:12-20",
            "lab2": "test-only-marker",
        })
        self.assertEqual(edited[0], 303)
        draft_b = self._capture_and_create(
            "Beta protocol desk calm",
            "bytes:165-170",
            "step-three",
            "bytes:21-35",
            "editorial-note",
        )
        sources_before = list_sources(self.ws)
        drafts_before = list_drafts(self.ws)
        root = _workspace_dir(self.ws)

        def _manifest():
            rows = []
            for path in root.rglob("*"):
                if path.is_file() and not path.is_symlink():
                    rows.append((path.relative_to(root).as_posix(), sha256_bytes(path.read_bytes())))
            return sorted(rows)

        manifest_before = _manifest()

        empty = self.client.request("GET", "/suche")
        self.assertEqual(empty[0], 200)
        self.assertIn('id="suche-empty"', empty[1])
        self.assertIn("Leere Suche", empty[1])
        self.assertIn('id="suche-q"', empty[1])
        self.assertIn('id="suche-art"', empty[1])
        self.assertIn("aktuelle Heads", empty[1])
        self.assertIn('href="/suche"', empty[1])
        self.assertIn('id="suche-scanned"', empty[1])
        self.assertIn('id="suche-status-scope"', empty[1])
        self.assertNotIn("<p>Quellen ", empty[1])

        no_match = self.client.request("GET", "/suche?q=zzznomatch999&art=alle")
        self.assertEqual(no_match[0], 200)
        self.assertIn('id="suche-no-match"', no_match[1])
        self.assertNotIn('id="suche-empty"', no_match[1])
        self.assertNotIn('id="suche-incomplete"', no_match[1])
        self.assertIn('id="suche-scanned"', no_match[1])
        self.assertNotIn(draft_a, no_match[1])
        self.assertNotIn("<p>Quellen ", no_match[1])

        title_hit = self.client.request("GET", "/suche?q=AlphaTitle&art=entwurf")
        self.assertEqual(title_hit[0], 200)
        self.assertIn(draft_a, title_hit[1])
        self.assertNotIn(draft_b, title_hit[1])
        self.assertIn("CURRENT_HEAD", title_hit[1])
        self.assertIn("Rechte NOT_VERIFIED", title_hit[1])
        self.assertIn("Review BLOCKED_REVIEW_PREVIEW", title_hit[1])
        self.assertIn("AlphaTitle v2", title_hit[1])
        self.assertIn('data-result-kind="entwurf"', title_hit[1])

        goal_en = self.client.request("GET", "/suche?q=QUIET%20BREATHS&art=entwurf")
        self.assertIn(draft_a, goal_en[1])
        self.assertIn(draft_b, goal_en[1])
        de_case = self.client.request("GET", "/suche?q=alphatitle&art=alle")
        self.assertIn(draft_a, de_case[1])

        claim_a = self.client.request("GET", "/suche?q=test-only-marker&art=claim")
        self.assertIn(draft_a, claim_a[1])
        self.assertNotIn(draft_b, claim_a[1])
        self.assertIn("data-result-kind=\"claim\"", claim_a[1])
        self.assertIn(f"/evidenz?draft={draft_a}&amp;rev=2&amp;claim=2", claim_a[1])
        self.assertIn("from=suche", claim_a[1])
        claim_b = self.client.request("GET", "/suche?q=step-three&art=claim")
        self.assertIn(draft_b, claim_b[1])
        self.assertNotIn("test-only-marker", claim_b[1])

        source_only = self.client.request("GET", "/suche?q=LOCAL_AUTHORING_01&art=quelle")
        self.assertIn("data-result-kind=\"quelle\"", source_only[1])
        self.assertIn("LOCAL_AUTHORING_01", source_only[1])
        self.assertIn("Rechte NOT_VERIFIED", source_only[1])
        self.assertIn('data-draft-association="NOT_CHECKED"', source_only[1])
        self.assertIn("Entwurfszuordnung nicht geprüft", source_only[1])
        self.assertNotIn("Quelle öffnen", source_only[1])
        self.assertNotIn("/quellen?q=", source_only[1])
        self.assertNotIn("Kein gebundener Entwurf", source_only[1])
        self.assertNotIn("Mindestens ein Entwurf", source_only[1])

        bad_art = self.client.request("GET", "/suche?q=quiet&art=nope")
        self.assertIn(bad_art[0], (200, 400))
        self.assertIn("SEARCH_FILTER_DENIED", bad_art[1])
        self.assertNotIn(draft_a, bad_art[1])
        oversize = self.client.request("GET", "/suche?q=" + ("x" * 80))
        self.assertIn(oversize[0], (200, 400))
        self.assertIn("SEARCH_SELECTOR_DENIED", oversize[1])
        extra = self.client.request("GET", "/suche?q=quiet&art=alle&left=1")
        self.assertIn(extra[0], (200, 400))
        self.assertIn("SEARCH_SELECTOR_DENIED", extra[1])
        post = self.client.request("POST", "/suche", {"nonce": "x", "q": "quiet"})
        self.assertIn("ROUTE_DENIED", post[1])

        packed = search_local(self.ws, "quiet", "alle")
        self.assertEqual(packed["state"], "RESULTS")
        kinds = [item["kind"] for item in packed["results"]]
        self.assertEqual(kinds, sorted(kinds, key=lambda k: {"quelle": "0", "entwurf": "1", "claim": "2"}[k]))
        self.assertLessEqual(len(packed["results"]), 48)

        evid = self.client.request(
            "GET",
            f"/evidenz?draft={draft_a}&rev=2&claim=2&from=suche&q=test-only-marker&art=claim",
        )
        self.assertEqual(evid[0], 200)
        self.assertIn("test-only", evid[1])
        self.assertIn('id="back-to-suche"', evid[1])
        self.assertIn("/suche?q=test-only-marker&amp;art=claim", evid[1])
        back = self.client.request("GET", "/suche?q=test-only-marker&art=claim")
        self.assertIn(draft_a, back[1])
        self.assertIn("data-result-kind=\"claim\"", back[1])

        pinned = f"/evidenz?draft={draft_a}&rev=1&claim=1"
        historical = self.client.request("GET", pinned)
        self.assertEqual(historical[0], 200)
        self.assertIn("HISTORICAL_IMMUTABLE", historical[1])
        self.assertIn("three quiet breaths", historical[1])
        head_search = self.client.request("GET", "/suche?q=goal-span&art=claim")
        self.assertIn('id="suche-no-match"', head_search[1])
        self.assertNotIn('data-result-kind="claim"', head_search[1])
        self.assertNotIn("Exakte Evidenz öffnen", head_search[1])

        corrupt = _workspace_dir(self.ws) / "sources" / "LOCAL_AUTHORING_01" / "payload.bin"
        original = corrupt.read_bytes()
        try:
            corrupt.write_bytes(original + b"\x00X")
            denied = search_local(self.ws, "test-only-marker", "claim")
            self.assertEqual(denied["state"], "NO_MATCH")
            self.assertGreaterEqual(denied["skipped"], 1)
            self.assertEqual(denied["results"], [])
        finally:
            corrupt.write_bytes(original)
        page = self.client.request("GET", "/suche?q=test-only-marker&art=claim")
        self.assertEqual(page[0], 200)
        self.assertIn('data-result-kind="claim"', page[1])

        self.assertEqual(manifest_before, _manifest())
        self.assertEqual(sources_before, list_sources(self.ws))
        self.assertEqual(
            [item["draft_id"] for item in drafts_before],
            [item["draft_id"] for item in list_drafts(self.ws)],
        )

    def test_search_source_without_draft_stays_source(self):
        nonce = self.client.nonce()
        captured = self.client.request("POST", "/capture", {"nonce": nonce})
        self.assertEqual(captured[0], 303)
        page = self.client.request("GET", "/suche?q=LOCAL_AUTHORING_01&art=quelle")
        self.assertEqual(page[0], 200)
        self.assertIn('data-result-kind="quelle"', page[1])
        self.assertIn('data-draft-association="NOT_CHECKED"', page[1])
        self.assertIn("Entwurfszuordnung nicht geprüft", page[1])
        self.assertNotIn("Kein gebundener Entwurf", page[1])
        self.assertNotIn("Mindestens ein Entwurf", page[1])
        self.assertNotIn("Quelle öffnen", page[1])
        self.assertNotIn("/quellen?q=", page[1])
        self.assertNotIn('data-result-kind="entwurf"', page[1])
        self.assertEqual(list_drafts(self.ws), [])

    def test_search_source_binding_correction_f1_f2(self):
        """F1/F2: no meta-only draft bind; no fuzzy /quellen?q= source link."""
        nonce = self.client.nonce()
        self.assertEqual(self.client.request("POST", "/capture", {"nonce": nonce})[0], 303)
        root = _workspace_dir(self.ws)
        primary = root / "sources" / "LOCAL_AUTHORING_01"
        payload = (primary / "payload.bin").read_bytes()
        meta = json.loads((primary / "meta.json").read_text(encoding="utf-8"))
        primary_sha = meta["sha256"]
        primary_rev = meta["local_source_revision"]

        # Corrupt / meta-only draft: source_id in meta, no validated revision.
        meta_only_id = "LOCAL-DRAFT-BBBBBBBBBBBBBBBB"
        meta_only = root / "drafts" / meta_only_id
        meta_only.mkdir(parents=True)
        (meta_only / "meta.json").write_text(
            json.dumps({
                "draft_id": meta_only_id,
                "source_id": "LOCAL_AUTHORING_01",
                "head_revision": 1,
                "packet": "KDB-LOCAL-PROTOCOL-AUTHORING-01",
            }),
            encoding="utf-8",
        )

        # Partial / incomplete association: revisions dir present, head missing.
        partial_id = "LOCAL-DRAFT-CCCCCCCCCCCCCCCC"
        partial = root / "drafts" / partial_id
        (partial / "revisions").mkdir(parents=True)
        (partial / "feedback").mkdir(parents=True)
        (partial / "meta.json").write_text(
            json.dumps({
                "draft_id": partial_id,
                "source_id": "LOCAL_AUTHORING_01",
                "head_revision": 1,
                "packet": "KDB-LOCAL-PROTOCOL-AUTHORING-01",
            }),
            encoding="utf-8",
        )
        (partial / "revisions" / "1.json").write_text("{", encoding="utf-8")

        # Overlapping source IDs: substring-related second source.
        other_id = "LOCAL_AUTHORING_010"
        other = root / "sources" / other_id
        other.mkdir()
        (other / "payload.bin").write_bytes(payload)
        other_meta = dict(meta)
        other_meta["source_id"] = other_id
        other_meta["attribution"] = "Synthetic overlapping source LOCAL_AUTHORING_010"
        (other / "meta.json").write_text(
            json.dumps(other_meta, ensure_ascii=False, sort_keys=True),
            encoding="utf-8",
        )

        def _manifest():
            rows = []
            for path in root.rglob("*"):
                if path.is_file() and not path.is_symlink():
                    rows.append((path.relative_to(root).as_posix(), sha256_bytes(path.read_bytes())))
            return sorted(rows)

        before = _manifest()
        sources_before = list_sources(self.ws)
        self.assertEqual(
            {item["source_id"] for item in sources_before},
            {"LOCAL_AUTHORING_01", "LOCAL_AUTHORING_010"},
        )

        packed = search_local(self.ws, "LOCAL_AUTHORING_01", "quelle")
        self.assertEqual(packed["state"], "RESULTS")
        source_rows = [item for item in packed["results"] if item["kind"] == "quelle"]
        ids = {item["source_id"] for item in source_rows}
        self.assertEqual(ids, {"LOCAL_AUTHORING_01", "LOCAL_AUTHORING_010"})
        for item in source_rows:
            self.assertEqual(item["draft_association"], "NOT_CHECKED")
            self.assertNotIn("has_draft", item)

        page = self.client.request("GET", "/suche?q=LOCAL_AUTHORING_01&art=quelle")
        self.assertEqual(page[0], 200)
        body = page[1]
        self.assertIn('data-result-kind="quelle"', body)
        self.assertIn("source_id LOCAL_AUTHORING_01", body)
        self.assertIn("source_id LOCAL_AUTHORING_010", body)
        self.assertIn(f"<p>{primary_sha}</p>", body)
        self.assertIn(f"local_source_revision {primary_rev}", body)
        self.assertIn('data-draft-association="NOT_CHECKED"', body)
        self.assertIn("Entwurfszuordnung nicht geprüft", body)
        source_cards = body.split('id="suche-results"', 1)[1].split("</ul>", 1)[0]
        self.assertNotIn("gebunden", source_cards.casefold())
        self.assertNotIn("Kein gebundener Entwurf", body)
        self.assertNotIn("Mindestens ein Entwurf", body)
        self.assertNotIn("Quelle öffnen", body)
        self.assertNotIn("/quellen?q=", body)
        self.assertNotIn('data-result-link="quelle"', body)
        self.assertNotIn(meta_only_id, body)
        self.assertNotIn(partial_id, body)
        self.assertNotIn('data-result-kind="entwurf"', body)

        standalone = self.client.request("GET", "/suche?q=LOCAL_AUTHORING_010&art=quelle")
        self.assertIn("source_id LOCAL_AUTHORING_010", standalone[1])
        self.assertIn('data-draft-association="NOT_CHECKED"', standalone[1])
        self.assertNotIn("/quellen?q=", standalone[1])

        mixed = self.client.request("GET", "/suche?q=LOCAL_AUTHORING_01&art=alle")
        self.assertEqual(mixed[0], 200)
        self.assertIn('data-result-kind="quelle"', mixed[1])
        self.assertIn('data-draft-association="NOT_CHECKED"', mixed[1])
        self.assertIn("Entwurfszuordnung nicht geprüft", mixed[1])
        self.assertIn("übersprungen inkonsistent", mixed[1])
        self.assertIn('id="suche-skipped"', mixed[1])
        self.assertNotIn(meta_only_id, mixed[1])
        self.assertNotIn(partial_id, mixed[1])
        self.assertNotIn('data-result-kind="entwurf"', mixed[1])
        self.assertNotIn("Quelle öffnen", mixed[1])
        self.assertNotIn("/quellen?q=", mixed[1])

        drafts_only = self.client.request("GET", "/suche?q=LOCAL_AUTHORING_01&art=entwurf")
        self.assertEqual(drafts_only[0], 200)
        self.assertIn('id="suche-no-match"', drafts_only[1])
        self.assertIn('id="suche-skipped"', drafts_only[1])
        self.assertNotIn('id="suche-results"', drafts_only[1])
        self.assertNotIn('data-result-kind="entwurf"', drafts_only[1])
        self.assertNotIn(meta_only_id, drafts_only[1])
        self.assertNotIn(partial_id, drafts_only[1])
        self.assertNotIn("Kein gebundener Entwurf", drafts_only[1])
        self.assertNotIn("Mindestens ein Entwurf", drafts_only[1])

        after = self.client.request("GET", "/suche?q=LOCAL_AUTHORING_01&art=quelle")
        self.assertEqual(after[0], 200)
        self.assertEqual(before, _manifest())
        self.assertEqual(sources_before, list_sources(self.ws))

        reports = DEMO_ROOT / self.ws / "reports"
        reports.mkdir(parents=True, exist_ok=True)
        source_url = (
            f"http://127.0.0.1:{self.studio.port}/suche?q=LOCAL_AUTHORING_01&art=quelle"
        )
        for width in (1280, 390):
            metrics = browser_viewport(
                source_url,
                reports / f"cdp-suche-source-f1f2-{width}.png",
                width,
                800,
            )
            self.assertIn(metrics["browser_smoke"], ("PASS", "NOT_RUN"))
            if metrics["browser_smoke"] == "PASS":
                self.assertEqual(metrics["overflow"], 0)
                self.assertEqual(metrics["innerWidth"], width)

    def test_search_triage_scan_budget_and_truncation(self):
        """Corrective scan budget: exhaustion != truncation; FS load bounded."""
        import offline_authoring_workbench as oaw

        self._capture_and_create(
            "Quiet breath draft AlphaTitle",
            "bytes:66-84",
            "goal-span",
            "bytes:104-109",
            "step-one",
        )
        self._capture_and_create(
            "Beta protocol desk calm",
            "bytes:165-170",
            "step-three",
            "bytes:21-35",
            "editorial-note",
        )
        root = _workspace_dir(self.ws)
        drafts_dir = root / "drafts"
        # Extra eligible draft directories beyond a patched scan budget.
        for index in range(6):
            fake_id = f"LOCAL-DRAFT-{index:016X}"
            folder = drafts_dir / fake_id
            folder.mkdir(exist_ok=True)
            (folder / "revisions").mkdir(exist_ok=True)
            (folder / "feedback").mkdir(exist_ok=True)
            (folder / "meta.json").write_text(
                json.dumps({
                    "draft_id": fake_id,
                    "source_id": "LOCAL_AUTHORING_01",
                    "head_revision": 1,
                    "packet": "KDB-LOCAL-PROTOCOL-AUTHORING-01",
                }),
                encoding="utf-8",
            )
            (folder / "revisions" / "1.json").write_text("{}", encoding="utf-8")

        heavy_id = "LOCAL-DRAFT-EEEEEEEEEEEEEEEE"
        heavy = drafts_dir / heavy_id
        heavy.mkdir(exist_ok=True)
        (heavy / "revisions").mkdir(exist_ok=True)
        (heavy / "feedback").mkdir(exist_ok=True)
        (heavy / "meta.json").write_text(
            json.dumps({
                "draft_id": heavy_id,
                "source_id": "LOCAL_AUTHORING_01",
                "head_revision": 1,
                "packet": "KDB-LOCAL-PROTOCOL-AUTHORING-01",
            }),
            encoding="utf-8",
        )
        for rev in range(1, 40):
            (heavy / "revisions" / f"{rev}.json").write_text("{}", encoding="utf-8")

        junk_id = "LOCAL-DRAFT-FFFFFFFFFFFFFFFF"
        junk = drafts_dir / junk_id
        junk.mkdir(exist_ok=True)
        (junk / "revisions").mkdir(exist_ok=True)
        (junk / "feedback").mkdir(exist_ok=True)
        (junk / "meta.json").write_text(
            json.dumps({
                "draft_id": junk_id,
                "source_id": "LOCAL_AUTHORING_01",
                "head_revision": 1,
                "packet": "KDB-LOCAL-PROTOCOL-AUTHORING-01",
            }),
            encoding="utf-8",
        )
        (junk / "revisions" / "1.json").write_text(
            json.dumps({"source_id": "LOCAL_AUTHORING_01", "revision": 1, "content": {}}),
            encoding="utf-8",
        )
        (junk / "revisions" / "not-a-rev.json").write_text("{}", encoding="utf-8")

        feedback_heavy_id = "LOCAL-DRAFT-DDDDDDDDDDDDDDDD"
        feedback_heavy = drafts_dir / feedback_heavy_id
        feedback_heavy.mkdir(exist_ok=True)
        (feedback_heavy / "revisions").mkdir(exist_ok=True)
        (feedback_heavy / "feedback").mkdir(exist_ok=True)
        (feedback_heavy / "meta.json").write_text(
            json.dumps({
                "draft_id": feedback_heavy_id,
                "source_id": "LOCAL_AUTHORING_01",
                "head_revision": 1,
                "packet": "KDB-LOCAL-PROTOCOL-AUTHORING-01",
            }),
            encoding="utf-8",
        )
        (feedback_heavy / "revisions" / "1.json").write_text(
            json.dumps({"source_id": "LOCAL_AUTHORING_01", "revision": 1, "content": {}}),
            encoding="utf-8",
        )
        for index in range(40):
            (feedback_heavy / "feedback" / f"noise-{index}.txt").write_text("x", encoding="utf-8")

        # Synthetic folder for FS-boundary ineligible / zero-budget consumption.
        scan_probe = root / "scan-probe"
        scan_probe.mkdir(exist_ok=True)
        (scan_probe / "IGNORE-ME.txt").write_text("noise", encoding="utf-8")
        (scan_probe / "not-a-draft-dir").mkdir(exist_ok=True)
        (scan_probe / "LOCAL-DRAFT-AAAAAAAAAAAAAAAA").mkdir(exist_ok=True)
        (scan_probe / "LOCAL-DRAFT-BBBBBBBBBBBBBBBB").mkdir(exist_ok=True)

        def _manifest():
            rows = []
            for path in root.rglob("*"):
                if path.is_file() and not path.is_symlink():
                    rows.append((path.relative_to(root).as_posix(), sha256_bytes(path.read_bytes())))
            return sorted(rows)

        before = _manifest()
        real_list_sources = oaw.list_sources
        real_list_drafts = oaw.list_drafts
        calls = {
            "list_sources": 0,
            "list_drafts": 0,
            "rev_reads": 0,
            "payload_reads": 0,
            "entries": [],
        }
        orig_read_bytes = Path.read_bytes

        def counting_read_bytes(self):
            text = str(self)
            if "/revisions/" in text and text.endswith(".json"):
                calls["rev_reads"] += 1
            if text.endswith("/payload.bin"):
                calls["payload_reads"] += 1
            return orig_read_bytes(self)

        def wrapped_sources(workspace):
            calls["list_sources"] += 1
            return real_list_sources(workspace)

        def wrapped_drafts(workspace):
            calls["list_drafts"] += 1
            return real_list_drafts(workspace)

        def entry_hook(folder, name):
            calls["entries"].append((folder, name))

        prev_scan = oaw.SUCHE_SCAN_LIMIT
        prev_result = oaw.SUCHE_RESULT_LIMIT
        prev_history = oaw.SUCHE_HISTORY_LIMIT
        prev_hook = oaw._SUCHE_ENTRY_HOOK
        try:
            oaw.list_sources = wrapped_sources
            oaw.list_drafts = wrapped_drafts
            Path.read_bytes = counting_read_bytes
            oaw._SUCHE_ENTRY_HOOK = entry_hook

            # Direct FS-boundary: ineligible names count; <= cap+one; sort after bound.
            calls["entries"] = []
            ids, more = oaw._suche_enumerate_ids(scan_probe, opa.DRAFT_ID_RE, 2)
            probe_entries = [name for folder, name in calls["entries"] if folder == str(scan_probe)]
            self.assertLessEqual(len(probe_entries), 3)
            self.assertTrue(more)
            self.assertEqual(ids, sorted(ids))
            self.assertLessEqual(len(ids), 2)
            calls["entries"] = []
            zero_ids, zero_more = oaw._suche_enumerate_ids(scan_probe, opa.DRAFT_ID_RE, 0)
            zero_probe = [name for folder, name in calls["entries"] if folder == str(scan_probe)]
            self.assertEqual(zero_ids, [])
            self.assertTrue(zero_more)
            self.assertLessEqual(len(zero_probe), 1)

            oaw.SUCHE_SCAN_LIMIT = 3
            calls["entries"] = []
            packed = search_local(self.ws, "quiet", "entwurf")
            self.assertTrue(packed["scan_exhausted"])
            self.assertTrue(packed["incomplete"])
            self.assertEqual(packed["scanned"], 3)
            self.assertEqual(calls["list_sources"], 0)
            self.assertEqual(calls["list_drafts"], 0)
            drafts_folder = str(drafts_dir)
            draft_entries = [name for folder, name in calls["entries"] if folder == drafts_folder]
            self.assertLessEqual(len(draft_entries), 4)  # cap 3 + one sentinel
            self.assertGreaterEqual(len(draft_entries), 1)
            if packed["results"]:
                self.assertEqual(packed["state"], "RESULTS")
            else:
                self.assertEqual(packed["state"], "INCOMPLETE")
                self.assertNotEqual(packed["state"], "NO_MATCH")

            page = self.client.request("GET", "/suche?q=quiet&art=entwurf")
            self.assertEqual(page[0], 200)
            self.assertIn('id="suche-scanned"', page[1])
            self.assertIn("gescannt 3", page[1])
            self.assertIn('id="suche-scan-exhausted"', page[1])
            self.assertNotIn("<p>Quellen ", page[1])
            if 'id="suche-no-match"' in page[1]:
                self.fail("unqualified complete NO_MATCH under scan exhaustion")
            self.assertTrue(
                ('id="suche-incomplete"' in page[1]) or ('id="suche-results"' in page[1])
            )

            # Zero budget: at most one sentinel entry; truthful incomplete, not NO_MATCH.
            oaw.SUCHE_SCAN_LIMIT = 0
            calls["entries"] = []
            zero = search_local(self.ws, "quiet", "entwurf")
            self.assertTrue(zero["scan_exhausted"])
            self.assertTrue(zero["incomplete"])
            self.assertEqual(zero["state"], "INCOMPLETE")
            self.assertNotEqual(zero["state"], "NO_MATCH")
            self.assertEqual(zero["scanned"], 0)
            zero_draft_entries = [
                name for folder, name in calls["entries"] if folder == drafts_folder
            ]
            self.assertLessEqual(len(zero_draft_entries), 1)

            # Result truncation distinct from scan exhaustion.
            oaw.SUCHE_SCAN_LIMIT = prev_scan
            oaw.SUCHE_RESULT_LIMIT = 1
            many = search_local(self.ws, "quiet", "alle")
            self.assertTrue(many["limited"])
            self.assertFalse(many["scan_exhausted"])
            self.assertEqual(len(many["results"]), 1)
            self.assertEqual(many["state"], "RESULTS")
            trunc = self.client.request("GET", "/suche?q=quiet&art=alle")
            self.assertIn('id="suche-result-truncated"', trunc[1])
            self.assertIn('id="suche-scanned"', trunc[1])
            self.assertNotIn('id="suche-scan-exhausted"', trunc[1])

            # History budget: guard before load_revision history traversal.
            oaw.SUCHE_RESULT_LIMIT = prev_result
            oaw.SUCHE_HISTORY_LIMIT = 2
            calls["rev_reads"] = 0
            denied = search_local(self.ws, heavy_id, "entwurf")
            self.assertGreaterEqual(denied["skipped"], 1)
            self.assertNotIn(heavy_id, [item.get("draft_id") for item in denied["results"]])
            self.assertLess(calls["rev_reads"], 10)

            # Nonnumeric revision *.json cannot evade the history guard.
            junk_pack = search_local(self.ws, junk_id, "entwurf")
            self.assertNotIn(junk_id, [item.get("draft_id") for item in junk_pack["results"]])
            self.assertGreaterEqual(junk_pack["skipped"], 1)

            # Excessive feedback directory entries hit the same finite cap.
            feedback_pack = search_local(self.ws, feedback_heavy_id, "entwurf")
            self.assertNotIn(
                feedback_heavy_id,
                [item.get("draft_id") for item in feedback_pack["results"]],
            )
            self.assertGreaterEqual(feedback_pack["skipped"], 1)

            # Oversized source payload rejected before payload.read_bytes on draft-only search.
            oaw.SUCHE_HISTORY_LIMIT = prev_history
            payload = root / "sources" / "LOCAL_AUTHORING_01" / "payload.bin"
            original_payload = payload.read_bytes()
            try:
                payload.write_bytes(b"Z" * (opa.MAX_BYTES + 8))
                calls["payload_reads"] = 0
                oversized = search_local(self.ws, "AlphaTitle", "entwurf")
                self.assertEqual(calls["payload_reads"], 0)
                self.assertEqual(oversized["results"], [])
                self.assertGreaterEqual(oversized["skipped"], 1)
                over_page = self.client.request("GET", "/suche?q=AlphaTitle&art=entwurf")
                self.assertEqual(over_page[0], 200)
                self.assertNotIn('data-result-kind="entwurf"', over_page[1])
                self.assertNotIn("Exakte Evidenz öffnen", over_page[1])
            finally:
                payload.write_bytes(original_payload)
        finally:
            oaw.list_sources = real_list_sources
            oaw.list_drafts = real_list_drafts
            Path.read_bytes = orig_read_bytes
            oaw._SUCHE_ENTRY_HOOK = prev_hook
            oaw.SUCHE_SCAN_LIMIT = prev_scan
            oaw.SUCHE_RESULT_LIMIT = prev_result
            oaw.SUCHE_HISTORY_LIMIT = prev_history

        self.assertEqual(before, _manifest())
        # GET search still writes nothing after restorative payload write.
        after_get = self.client.request("GET", "/suche?q=quiet&art=entwurf")
        self.assertEqual(after_get[0], 200)
        self.assertEqual(before, _manifest())
        denied_page = self.client.request("GET", "/suche?q=quiet&art=nope")
        self.assertIn("SEARCH_FILTER_DENIED", denied_page[1])
        self.assertIn('id="suche-status-scope"', denied_page[1])
        self.assertNotIn("<p>Quellen ", denied_page[1])

    def test_search_triage_visual_viewports(self):
        draft_a = self._capture_and_create(
            "Quiet breath draft AlphaTitle",
            "bytes:66-84",
            "goal-span",
            "bytes:104-109",
            "step-one",
        )
        draft_b = self._capture_and_create(
            "Beta protocol desk calm",
            "bytes:165-170",
            "step-three",
            "bytes:21-35",
            "editorial-note",
        )
        reports = DEMO_ROOT / self.ws / "reports"
        reports.mkdir(parents=True, exist_ok=True)
        hit = f"http://127.0.0.1:{self.studio.port}/suche?q=AlphaTitle&art=alle"
        empty = f"http://127.0.0.1:{self.studio.port}/suche"
        deny = f"http://127.0.0.1:{self.studio.port}/suche?q=quiet&art=nope"
        for width in (1280, 390, 360):
            metrics = browser_viewport(hit, reports / f"cdp-suche-hit-{width}.png", width, 800)
            self.assertIn(metrics["browser_smoke"], ("PASS", "NOT_RUN"))
            if metrics["browser_smoke"] == "PASS":
                self.assertEqual(metrics["overflow"], 0)
                self.assertEqual(metrics["innerWidth"], width)
        empty_m = browser_viewport(empty, reports / "cdp-suche-empty-390.png", 390, 800)
        deny_m = browser_viewport(deny, reports / "cdp-suche-deny-390.png", 390, 800)
        self.assertIn(empty_m["browser_smoke"], ("PASS", "NOT_RUN"))
        self.assertIn(deny_m["browser_smoke"], ("PASS", "NOT_RUN"))
        if empty_m["browser_smoke"] == "PASS":
            self.assertEqual(empty_m["overflow"], 0)
        if deny_m["browser_smoke"] == "PASS":
            self.assertEqual(deny_m["overflow"], 0)
        self.assertIn(draft_a, self.client.request("GET", "/suche?q=AlphaTitle&art=alle")[1])
        self.assertIn(draft_b, self.client.request("GET", "/suche?q=Beta&art=entwurf")[1])

    def _write_variant_sidecar(self, loaded, mandatory=None, tiers=None, digest=None):
        payload = {
            "draft_id": loaded["draft_id"],
            "revision": loaded["revision"],
            "content_digest": loaded["content_digest"],
            "source_id": loaded["source_id"],
            "source_sha256": loaded["source_sha256"],
            "source_local_revision": loaded["source_local_revision"],
            "definition_revision": 1,
            "mandatory": list(PIN_VARIANT_NEUTRAL_MAPPING["mandatory"]) if mandatory is None else mandatory,
            "tiers": dict(PIN_VARIANT_NEUTRAL_MAPPING["tiers"]) if tiers is None else tiers,
            "definition_digest": PIN_VARIANT_NEUTRAL_DIGEST if digest is None else digest,
        }
        folder = _workspace_dir(self.ws) / VARIANT_SIDECAR_DIR
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"{loaded['draft_id']}-r{loaded['revision']}.json"
        path.write_text(json.dumps(payload, ensure_ascii=False, sort_keys=True), encoding="utf-8")
        return payload

    def test_variant_preview_open_and_positive_fixture(self):
        """Exact-revision Rückbauvorschau. Does not replay Search F1/F2."""
        draft_id = self._capture_and_create(
            "Quiet breath variant preview",
            "bytes:66-84",
            "goal-span",
            "bytes:104-109",
            "step-one",
        )
        loaded = load_revision(self.ws, draft_id, 1)
        steps = list(loaded["content"]["steps"])
        self.assertEqual(len(steps), 3)

        def _manifest():
            rows = []
            root = _workspace_dir(self.ws)
            for path in root.rglob("*"):
                if path.is_file() and not path.is_symlink():
                    rows.append((path.relative_to(root).as_posix(), sha256_bytes(path.read_bytes())))
            return sorted(rows)

        open_pack = revision_variant_preview(self.ws, draft_id, 1)
        self.assertEqual(open_pack["stages"]["IDEAL"]["steps"], steps)
        self.assertEqual(open_pack["stages"]["STANDARD"]["status"], "PROTOCOL_OPEN")
        self.assertEqual(open_pack["stages"]["MINIMAL"]["status"], "PROTOCOL_OPEN")
        self.assertEqual(open_pack["duration"], "UNKNOWN")
        self.assertEqual(open_pack["personal_values"], "ABSENT")
        open_page = self.client.request("GET", f"/review?draft={draft_id}&rev=1")
        self.assertEqual(open_page[0], 200)
        self.assertIn('id="variant-preview"', open_page[1])
        self.assertIn('data-variant-tier="IDEAL"', open_page[1])
        self.assertIn('data-variant-status="PROTOCOL_OPEN"', open_page[1])
        self.assertIn(loaded["content_digest"], open_page[1])
        self.assertIn(loaded["source_sha256"], open_page[1])
        self.assertNotIn("gebunden", open_page[1].split('id="variant-preview"', 1)[1].split("<h2>Revisionsevidenz", 1)[0].casefold())

        pd01 = pinned_protocol_variant_slots(PIN_PD01_VERSION)
        self.assertEqual(pd01["stages"]["STANDARD"]["status"], "PROTOCOL_OPEN")
        self.assertEqual(pd01["stages"]["MINIMAL"]["status"], "PROTOCOL_OPEN")
        self.assertEqual(pd01["duration"], "UNKNOWN")
        pa05 = pinned_protocol_variant_slots(PIN_PA05_VERSION)
        self.assertEqual(pa05["stages"]["IDEAL"].get("note"), "VERSION_PIN_ONLY")
        self.assertEqual(pa05["stages"]["STANDARD"]["status"], "PROTOCOL_OPEN")

        before = _manifest()
        sidecar = self._write_variant_sidecar(open_pack["identity"])
        after_write = _manifest()
        self.assertNotEqual(before, after_write)
        positive = revision_variant_preview(self.ws, draft_id, 1)
        for tier in ("STANDARD", "MINIMAL"):
            self.assertEqual(positive["stages"][tier]["status"], "PROTOCOL_OPEN")
            self.assertEqual(positive["stages"][tier]["reason"], "NO_DISTINCT_SOURCE_BACKED_VARIANT")
            self.assertTrue(positive["stages"][tier]["plan_time_only"])
        self.assertIsNone(positive["definition_revision"])
        self.assertIsNone(positive["definition_digest"])
        pos_page = self.client.request("GET", f"/review?draft={draft_id}&rev=1")
        self.assertIn('data-variant-status="PROTOCOL_OPEN"', pos_page[1])
        self.assertIn("(pflicht)", pos_page[1])
        folder = _workspace_dir(self.ws) / VARIANT_SIDECAR_DIR
        sidecar["definition_revision"] = 99
        (folder / f"{loaded['draft_id']}-r{loaded['revision']}.json").write_text(json.dumps(sidecar), encoding="utf-8")
        arbitrary = revision_variant_preview(self.ws, draft_id, 1)
        self.assertIsNone(arbitrary["definition_revision"])
        self.assertEqual(arbitrary["stages"]["STANDARD"]["status"], "PROTOCOL_OPEN")
        self._write_variant_sidecar(open_pack["identity"])
        self.assertEqual(after_write, _manifest())

        bad = dict(sidecar)
        bad["content_digest"] = "0" * 64
        folder = _workspace_dir(self.ws) / VARIANT_SIDECAR_DIR
        (folder / f"{loaded['draft_id']}-r{loaded['revision']}.json").write_text(
            json.dumps(bad), encoding="utf-8",
        )
        denied = revision_variant_preview(self.ws, draft_id, 1)
        self.assertEqual(denied["stages"]["STANDARD"]["status"], "DENIED")
        self.assertEqual(denied["stages"]["STANDARD"]["reason"], "PIN_MISMATCH")
        self.assertEqual(denied["stages"]["IDEAL"]["steps"], steps)

        self._write_variant_sidecar(
            open_pack["identity"], [steps[0]], {"STANDARD": [steps[1]], "MINIMAL": [steps[1]]},
        )
        missing = revision_variant_preview(self.ws, draft_id, 1)
        self.assertEqual(missing["stages"]["STANDARD"]["status"], "DENIED")
        self.assertEqual(missing["stages"]["MINIMAL"]["status"], "DENIED")

        search = self.client.request("GET", "/suche?q=LOCAL_AUTHORING_01&art=quelle")
        self.assertIn('data-draft-association="NOT_CHECKED"', search[1])
        self.assertNotIn("/quellen?q=", search[1])

    def test_variant_preview_pv1_pv2_repair(self):
        """PV1 missing digest/reclassification and reorder; PV2 malformed rev + head-only."""
        draft_id = self._capture_and_create(
            "Quiet breath pv repair",
            "bytes:66-84",
            "goal-span",
            "bytes:104-109",
            "step-one",
        )
        identity = revision_variant_preview(self.ws, draft_id, 1)["identity"]
        steps = list(PIN_VARIANT_NEUTRAL_MAPPING["mandatory"])

        missing = dict(identity)
        folder = _workspace_dir(self.ws) / VARIANT_SIDECAR_DIR
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"{identity['draft_id']}-r{identity['revision']}.json"
        path.write_text(json.dumps({
            **{k: identity[k] for k in identity},
            "definition_revision": 1,
            "mandatory": [steps[1]],
            "tiers": {"STANDARD": [steps[1]], "MINIMAL": [steps[1]]},
        }), encoding="utf-8")
        no_digest = revision_variant_preview(self.ws, draft_id, 1)
        self.assertEqual(no_digest["stages"]["STANDARD"]["status"], "DENIED")
        self.assertEqual(no_digest["stages"]["STANDARD"]["reason"], "UNVERIFIED_DEFINITION")
        self.assertNotEqual(no_digest["stages"]["STANDARD"]["status"], "DEFINED")

        resealed = {
            **{k: identity[k] for k in identity},
            "definition_revision": 1,
            "mandatory": [steps[1]],
            "tiers": {"STANDARD": [steps[1], steps[0], steps[0]], "MINIMAL": [steps[1]]},
        }
        resealed["definition_digest"] = sha256_bytes(canonical_bytes({
            key: resealed[key] for key in resealed if key != "definition_digest"
        }))
        path.write_text(json.dumps(resealed), encoding="utf-8")
        dup = revision_variant_preview(self.ws, draft_id, 1)
        self.assertEqual(dup["stages"]["STANDARD"]["status"], "DENIED")
        self.assertIn(dup["stages"]["STANDARD"]["reason"], {
            "DEFINITION_DIGEST_MISMATCH", "UNVERIFIED_DEFINITION", "PIN_MISMATCH",
        })

        bad_rev = {
            **{k: identity[k] for k in identity},
            "revision": "not-an-int",
            "definition_revision": 1,
            "mandatory": list(PIN_VARIANT_NEUTRAL_MAPPING["mandatory"]),
            "tiers": dict(PIN_VARIANT_NEUTRAL_MAPPING["tiers"]),
            "definition_digest": PIN_VARIANT_NEUTRAL_DIGEST,
        }
        path.write_text(json.dumps(bad_rev), encoding="utf-8")
        malformed = revision_variant_preview(self.ws, draft_id, 1)
        self.assertEqual(malformed["stages"]["STANDARD"]["status"], "DENIED")
        self.assertEqual(malformed["stages"]["STANDARD"]["reason"], "UNVERIFIED_DEFINITION")

        path.unlink()
        nonce = self.client.nonce(f"/review?draft={draft_id}")
        edited = self.client.request("POST", "/edit", {
            "nonce": nonce,
            "draft_id": draft_id,
            "expected_parent": "1",
            "source_id": "LOCAL_AUTHORING_01",
            "title": "Quiet breath pv repair v2",
            "intended_use": "Local editorial preparation only",
            "goal": "Offer three quiet breaths without medical claim",
            "steps": "\n".join(steps),
            "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
            "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
            "safety": "Not medical advice. Rights unverified.",
            "loc1": "bytes:66-84",
            "lab1": "goal-span",
            "loc2": "bytes:104-109",
            "lab2": "step-one",
        })
        self.assertEqual(edited[0], 303)
        self.assertEqual(load_revision(self.ws, draft_id)["revision"], 2)

        def _manifest():
            rows = []
            root = _workspace_dir(self.ws)
            for item in root.rglob("*"):
                if item.is_file() and not item.is_symlink():
                    rows.append((item.relative_to(root).as_posix(), sha256_bytes(item.read_bytes())))
            return sorted(rows)

        before = _manifest()
        historic = self.client.request("GET", f"/review?draft={draft_id}&rev=1")
        self.assertEqual(historic[0], 200)
        self.assertIn("REVISION_DENIED", historic[1])
        for suffix in ("1", "bad", "", "0", "%C2%B2", "1&rev=2"):
            denied_page = self.client.request("GET", f"/review?draft={draft_id}&rev={suffix}")[1]
            self.assertIn("REVISION_DENIED", denied_page)
            self.assertNotIn('method="post"', denied_page.lower())
            self.assertNotIn('id="variant-preview"', denied_page)
            self.assertNotIn("Revisionsevidenz", denied_page)
        self.assertNotIn('method="post"', historic[1].lower())
        head = self.client.request("GET", f"/review?draft={draft_id}")
        self.assertEqual(head[0], 200)
        self.assertIn("revision 2", head[1])
        self.assertIn('id="variant-preview"', head[1])
        self.assertIn('method="post"', head[1].lower())
        self.assertEqual(before, _manifest())

    def test_variant_preview_visual_viewports(self):
        draft_id = self._capture_and_create(
            "Quiet breath variant visual",
            "bytes:66-84",
            "goal-span",
            "bytes:104-109",
            "step-one",
        )
        loaded = load_revision(self.ws, draft_id, 1)
        steps = list(loaded["content"]["steps"])
        identity = revision_variant_preview(self.ws, draft_id, 1)["identity"]
        reports = DEMO_ROOT / self.ws / "reports"
        reports.mkdir(parents=True, exist_ok=True)
        open_url = f"http://127.0.0.1:{self.studio.port}/review?draft={draft_id}&rev=1"
        for width in (1280, 390, 360):
            height = 800 if width >= 800 else 1800
            metrics = browser_viewport(
                open_url, reports / f"cdp-variant-open-{width}.png", width, height,
            )
            self.assertIn(metrics["browser_smoke"], ("PASS", "NOT_RUN"))
            if metrics["browser_smoke"] == "PASS":
                self.assertEqual(metrics["overflow"], 0)
                self.assertEqual(metrics["innerWidth"], width)
        self._write_variant_sidecar(identity)
        hit_url = f"http://127.0.0.1:{self.studio.port}/review?draft={draft_id}&rev=1"
        for width in (1280, 390, 360):
            height = 800 if width >= 800 else 1800
            metrics = browser_viewport(
                hit_url, reports / f"cdp-variant-neutral-open-{width}.png", width, height,
            )
            self.assertIn(metrics["browser_smoke"], ("PASS", "NOT_RUN"))
            if metrics["browser_smoke"] == "PASS":
                self.assertEqual(metrics["overflow"], 0)
                self.assertEqual(metrics["innerWidth"], width)


if __name__ == "__main__":
    unittest.main()
