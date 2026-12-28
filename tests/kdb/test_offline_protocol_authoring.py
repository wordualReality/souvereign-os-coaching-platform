"""Targeted tests for local protocol authoring. No registry, Hosted, or P16 replay."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest
import uuid
from html.parser import HTMLParser
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
DEMO = REPO / "tests/kdb/demo-artifacts"
sys.path.insert(0, str(REPO / "services" / "kdb"))
from offline_protocol_authoring import (  # noqa: E402
    AuthoringError,
    add_feedback,
    browser_smoke_html,
    capture_source,
    create_draft,
    edit_draft,
    load_revision,
    render_html,
    write_report,
)
from offline_protocol_authoring_cli import main as cli_main  # noqa: E402

FIXTURE = REPO / "tests/kdb/fixtures/local_authoring_01_source.txt"
CLI = REPO / "services/kdb/offline_protocol_authoring_cli.py"
SOURCE_ID = "LOCAL_AUTHORING_01"


def _workspace():
    return "local-authoring-01-" + uuid.uuid4().hex[:10]


def _body(**overrides):
    body = {
        "title": "Quiet breath before desk work",
        "intended_use": "Local editorial preparation only",
        "goal": "Offer three quiet breaths without medical claim",
        "steps": [
            "Drop the shoulders",
            "Inhale for four seconds",
            "Exhale for six seconds",
        ],
        "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
        "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
        "safety_uncertainty_note": "Not medical advice. Rights unverified.",
        "claims": [
            {"locator": "bytes:66-84", "label": "goal-span"},
            {"locator": "bytes:104-109", "label": "step-one"},
        ],
    }
    body.update(overrides)
    return body


class _HtmlGuard(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = []
        self.hrefs = []

    def handle_starttag(self, tag, attrs):
        self.tags.append(tag)
        href = dict(attrs).get("href")
        if href:
            self.hrefs.append(href)


class LocalProtocolAuthoringTest(unittest.TestCase):
    def test_a1_capture_create_render_reopen(self):
        ws = _workspace()
        captured = capture_source(ws, FIXTURE, SOURCE_ID, "synthetic-operator", create_workspace=True)
        self.assertEqual(captured["status"], "CAPTURED")
        self.assertEqual(captured["rights_verification"], "NOT_VERIFIED")
        self.assertEqual(captured["canonical_source_version"], "NOT_A_SOURCE_VERSION")
        created = create_draft(ws, SOURCE_ID, _body())
        self.assertEqual(created["status"], "LOCAL_DRAFT")
        self.assertEqual(created["revision"], 1)
        self.assertEqual(created["validation_status"], "LOCAL_DRAFT_UNRESOLVED_REQUIRED")
        self.assertEqual(created["module_status"], "UNKNOWN_EXPLICIT")
        self.assertEqual(created["taxonomy_status"], "UNKNOWN_EXPLICIT")
        self.assertEqual(created["review_preview"], "BLOCKED_REVIEW_PREVIEW")
        self.assertEqual(created["promotion"], "NOT_ADMITTED")
        self.assertEqual(len(created["steps"]), 3)
        receipt = write_report(ws, created["draft_id"], 1, "authoring-r1.html")
        self.assertEqual(receipt["status"], "RENDERED")
        html_path = REPO / "tests/kdb/demo-artifacts" / ws / "reports" / "authoring-r1.html"
        page = html_path.read_text(encoding="utf-8")
        self.assertIn("Quiet breath before desk work", page)
        self.assertIn(captured["sha256"], page)
        self.assertIn("bytes:66-84", page)
        self.assertIn("Content-Security-Policy", page)
        self.assertIn("LOCAL_DRAFT_UNRESOLVED_REQUIRED", page)
        self.assertNotIn("STRUCTURALLY_COMPLETE", page)
        self.assertNotIn(str(REPO), page)
        self.assertNotIn("<script", page.lower())
        guard = _HtmlGuard()
        guard.feed(page)
        self.assertIn("nav", guard.tags)
        self.assertNotIn("form", guard.tags)
        proc = subprocess.run(
            [
                sys.executable, str(CLI), "show",
                "--workspace", ws,
                "--draft-id", created["draft_id"],
                "--revision", "1",
            ],
            cwd=str(REPO),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        reopened = json.loads(proc.stdout)
        self.assertEqual(reopened["content_digest"], created["content_digest"])
        self.assertEqual(reopened["source_sha256"], captured["sha256"])
        self.assertEqual(reopened["draft_id"], created["draft_id"])
        self.ws = ws
        self.draft_id = created["draft_id"]
        self.html_path = html_path
        self.created = created
        self.captured = captured

    def test_a2_feedback_edit_negatives(self):
        ws = _workspace()
        capture_source(ws, FIXTURE, SOURCE_ID, "synthetic-operator", create_workspace=True)
        v1 = create_draft(ws, SOURCE_ID, _body())
        fb = add_feedback(ws, v1["draft_id"], 1, "Clarify that this is not a medical protocol.")
        self.assertEqual(fb["bound_revision"], 1)
        v2_body = _body(title="Quiet breath before desk work v2")
        v2 = edit_draft(ws, v1["draft_id"], 1, v2_body)
        self.assertEqual(v2["revision"], 2)
        self.assertEqual(v2["parent_revision"], 1)
        self.assertNotEqual(v2["content_digest"], v1["content_digest"])
        self.assertEqual(v2["source_sha256"], v1["source_sha256"])
        self.assertEqual(v2["review_preview"], "BLOCKED_REVIEW_PREVIEW")
        loaded_v1 = load_revision(ws, v1["draft_id"], 1)
        self.assertEqual(loaded_v1["title"], v1["title"])
        self.assertEqual(len(loaded_v1["feedback"]), 1)
        loaded_v2 = load_revision(ws, v1["draft_id"], 2)
        self.assertEqual(loaded_v2["feedback"], [])
        with self.assertRaises(AuthoringError) as stale:
            edit_draft(ws, v1["draft_id"], 1, v2_body)
        self.assertEqual(stale.exception.code, "STALE_PARENT")
        with self.assertRaises(AuthoringError) as mismatch:
            add_feedback(ws, v1["draft_id"], 99, "Does not bind this revision.")
        self.assertEqual(mismatch.exception.code, "FEEDBACK_REVISION_MISMATCH")
        with self.assertRaises(AuthoringError):
            create_draft(ws, "LOCAL_MISSING_SRC", _body())
        with self.assertRaises(AuthoringError) as overlap:
            create_draft(ws, SOURCE_ID, _body(claims=[
                {"locator": "bytes:66-84", "label": "a"},
                {"locator": "bytes:70-90", "label": "b"},
            ]))
        self.assertEqual(overlap.exception.code, "OVERLAPPING_EVIDENCE_SPAN")
        with self.assertRaises(AuthoringError) as oob:
            create_draft(ws, SOURCE_ID, _body(claims=[{"locator": "bytes:0-9999", "label": "oob"}]))
        self.assertEqual(oob.exception.code, "OUT_OF_RANGE_EVIDENCE_SPAN")
        with self.assertRaises(AuthoringError) as wrong:
            create_draft(ws, SOURCE_ID, _body(claims=[{
                "locator": "bytes:66-84", "label": "x", "source_id": "LOCAL_OTHER",
            }]))
        self.assertEqual(wrong.exception.code, "WRONG_SOURCE_VERSION_LINK")
        with self.assertRaises(AuthoringError) as missing:
            create_draft(ws, SOURCE_ID, _body(owning_module_ref="INVENTED_MODULE"))
        self.assertEqual(missing.exception.code, "UNKNOWN_REQUIRED_FIELD")
        with self.assertRaises(AuthoringError) as parent_type:
            edit_draft(ws, v1["draft_id"], True, v2_body)
        self.assertEqual(parent_type.exception.code, "STALE_PARENT")
        still = load_revision(ws, v1["draft_id"], 1)
        self.assertEqual(still["content_digest"], v1["content_digest"])

    def test_a3_duplicate_malformed_injection(self):
        ws = _workspace()
        first = capture_source(ws, FIXTURE, SOURCE_ID, "synthetic-operator", create_workspace=True)
        replay = capture_source(ws, FIXTURE, SOURCE_ID, "synthetic-operator")
        self.assertEqual(replay["status"], "EXACT_REPLAY")
        self.assertEqual(replay["attribution"], first["attribution"])
        self.assertEqual(replay["relative_path"], first["relative_path"])
        self.assertEqual(replay["sha256"], first["sha256"])
        with self.assertRaises(AuthoringError) as provenance:
            capture_source(ws, FIXTURE, SOURCE_ID, "other-operator")
        self.assertEqual(provenance.exception.code, "PROVENANCE_CONFLICT")
        other = REPO / "tests/kdb/demo-artifacts" / ws / "other.txt"
        other.write_text("different-bytes-not-the-fixture\n", encoding="utf-8")
        with self.assertRaises(AuthoringError) as conflict:
            capture_source(ws, other, SOURCE_ID, "synthetic-operator")
        self.assertEqual(conflict.exception.code, "SOURCE_CONFLICT")
        with self.assertRaises(AuthoringError) as foreign:
            capture_source(ws, FIXTURE, "SC01_TAGESFOKUS", "synthetic-operator")
        self.assertEqual(foreign.exception.code, "FOREIGN_SOURCE_IDENTITY")
        oversized = REPO / "tests/kdb/demo-artifacts" / ws / "too-big.txt"
        oversized.write_bytes(b"x" * 65537)
        with self.assertRaises(AuthoringError) as big:
            capture_source(ws, oversized, "LOCAL_BIG_FILE", "synthetic-operator")
        self.assertEqual(big.exception.code, "INPUT_TOO_LARGE")
        with tempfile.TemporaryDirectory() as raw:
            link = Path(raw) / "link.txt"
            link.symlink_to(FIXTURE)
            with self.assertRaises(AuthoringError) as sym:
                capture_source(ws, link, "LOCAL_LINKED", "synthetic-operator")
            self.assertIn(sym.exception.code, ("SYMLINK_DENIED", "PATH_ESCAPE_DENIED"))
        capture_source(ws, FIXTURE, "LOCAL_SECOND_SRC", "synthetic-operator")
        with self.assertRaises(AuthoringError) as injected:
            create_draft(ws, "LOCAL_SECOND_SRC", _body(title="<script>alert(1)</script>"))
        self.assertEqual(injected.exception.code, "INVALID_FIELD")
        code = cli_main(["capture", "--workspace", ws, "--source", str(FIXTURE),
                         "--source-id", "NOT-LOCAL", "--attribution", "x"])
        self.assertEqual(code, 2)

    def test_a4_html_guard_and_browser_smoke(self):
        ws = _workspace()
        capture_source(ws, FIXTURE, SOURCE_ID, "synthetic-operator", create_workspace=True)
        created = create_draft(ws, SOURCE_ID, _body())
        add_feedback(ws, created["draft_id"], 1, "Keep the local draft blocked for review.")
        report = load_revision(ws, created["draft_id"], 1)
        page = render_html(report)
        self.assertIn("BLOCKED_REVIEW_PREVIEW", page)
        self.assertIn("LOCAL_DRAFT_UNRESOLVED_REQUIRED", page)
        self.assertIn("UNKNOWN_EXPLICIT", page)
        self.assertNotIn("STRUCTURALLY_COMPLETE", page)
        self.assertIn("LOCAL-FB-", page)
        self.assertIn("default-src 'none'", page)
        write_report(ws, created["draft_id"], 1, "authoring-smoke.html")
        html_path = REPO / "tests/kdb/demo-artifacts" / ws / "reports" / "authoring-smoke.html"
        shot = REPO / "tests/kdb/demo-artifacts" / ws / "reports" / "authoring-smoke.png"
        smoke = browser_smoke_html(html_path, screenshot=shot)
        self.assertIn(smoke["browser_smoke"], ("PASS", "NOT_RUN"))
        self.assertEqual(smoke["final_authority"], "NOT_ADMITTED")
        if smoke["browser_smoke"] == "PASS":
            self.assertTrue(html_path.is_file())

    def test_r1_d1_source_path_binding(self):
        ws = _workspace()
        captured = capture_source(ws, FIXTURE, SOURCE_ID, "synthetic-operator", create_workspace=True)
        created = create_draft(ws, SOURCE_ID, _body())
        with self.assertRaises(AuthoringError) as abs_id:
            create_draft(ws, "/tmp/LOCAL_ABS", _body())
        self.assertEqual(abs_id.exception.code, "FOREIGN_SOURCE_IDENTITY")
        with self.assertRaises(AuthoringError) as traversal:
            create_draft(ws, "../LOCAL_ESCAPE", _body())
        self.assertEqual(traversal.exception.code, "FOREIGN_SOURCE_IDENTITY")
        with self.assertRaises(AuthoringError) as undeclared:
            capture_source(
                ws,
                REPO / "docs/kdb/m01/LOCAL_PROTOCOL_AUTHORING.md",
                "LOCAL_DOC_SRC",
                "synthetic-operator",
            )
        self.assertEqual(undeclared.exception.code, "UNDECLARED_SYNTHETIC_INPUT")
        link = DEMO / ws / "alias-source.txt"
        link.symlink_to(FIXTURE)
        with self.assertRaises(AuthoringError) as linked:
            capture_source(ws, link, "LOCAL_WS_LINK", "synthetic-operator")
        self.assertEqual(linked.exception.code, "SYMLINK_DENIED")
        nested = DEMO / ws / "nested"
        nested.mkdir()
        (nested / "note.txt").write_text("LOCAL_DRAFT TEST_ONLY synthetic note.\n", encoding="utf-8")
        via = DEMO / ws / "via"
        via.symlink_to(nested)
        with self.assertRaises(AuthoringError) as ancestor:
            capture_source(ws, via / "note.txt", "LOCAL_NESTED_LINK", "synthetic-operator")
        self.assertIn(ancestor.exception.code, ("SYMLINK_DENIED", "PATH_ESCAPE_DENIED"))
        alias = "local-authoring-01-alias-" + uuid.uuid4().hex[:8]
        (DEMO / alias).symlink_to(DEMO / ws)
        with self.assertRaises(AuthoringError) as ws_link:
            capture_source(alias, FIXTURE, "LOCAL_ALIAS_SRC", "synthetic-operator")
        self.assertEqual(ws_link.exception.code, "SYMLINK_DENIED")
        payload = DEMO / ws / "sources" / SOURCE_ID / "payload.bin"
        original = payload.read_bytes()
        payload.write_bytes(b"tampered-source-bytes-not-matching-meta\n")
        with self.assertRaises(AuthoringError) as tampered:
            load_revision(ws, created["draft_id"], 1)
        self.assertEqual(tampered.exception.code, "SOURCE_HASH_MISMATCH")
        with self.assertRaises(AuthoringError) as edit_tampered:
            edit_draft(ws, created["draft_id"], 1, _body(title="Quiet breath before desk work v2"))
        self.assertEqual(edit_tampered.exception.code, "SOURCE_HASH_MISMATCH")
        meta = json.loads((DEMO / ws / "drafts" / created["draft_id"] / "meta.json").read_text(encoding="utf-8"))
        self.assertEqual(meta["head_revision"], 1)
        payload.write_bytes(original)
        rev_path = DEMO / ws / "drafts" / created["draft_id"] / "revisions" / "1.json"
        record = json.loads(rev_path.read_text(encoding="utf-8"))
        record["content_digest"] = "0" * 64
        rev_path.write_text(json.dumps(record) + "\n", encoding="utf-8")
        with self.assertRaises(AuthoringError) as digest:
            load_revision(ws, created["draft_id"], 1)
        self.assertEqual(digest.exception.code, "CONTENT_DIGEST_MISMATCH")
        self.assertEqual(captured["rights_verification"], "NOT_VERIFIED")

    def test_r1_d2_unresolved_required_status(self):
        ws = _workspace()
        capture_source(ws, FIXTURE, SOURCE_ID, "synthetic-operator", create_workspace=True)
        created = create_draft(ws, SOURCE_ID, _body())
        self.assertEqual(created["validation_status"], "LOCAL_DRAFT_UNRESOLVED_REQUIRED")
        self.assertIn("TAXONOMY_UNKNOWN_EXPLICIT", created["unresolved"])
        self.assertIn("RIGHTS_AND_LICENSE_NOT_ATTESTED", created["unresolved"])
        self.assertEqual(created["review_preview"], "BLOCKED_REVIEW_PREVIEW")
        pa05 = _body(
            owning_module_ref="05000000-0000-4000-8000-000000000013",
            taxonomy_version_ref="05000000-0000-4000-8000-000000000014",
        )
        second = create_draft(ws, SOURCE_ID, pa05)
        self.assertEqual(second["validation_status"], "LOCAL_DRAFT_UNRESOLVED_REQUIRED")
        self.assertEqual(second["module_status"], "LOCAL_FIXTURE_REF_UNVERIFIED")
        self.assertEqual(second["review_preview"], "BLOCKED_REVIEW_PREVIEW")
        with self.assertRaises(AuthoringError) as missing:
            create_draft(ws, SOURCE_ID, _body(owning_module_ref="INVENTED_MODULE"))
        self.assertEqual(missing.exception.code, "UNKNOWN_REQUIRED_FIELD")
        html_path = DEMO / ws / "reports" / "authoring-r1-d2.html"
        write_report(ws, created["draft_id"], 1, "authoring-r1-d2.html")
        page = html_path.read_text(encoding="utf-8")
        self.assertIn("LOCAL_DRAFT_UNRESOLVED_REQUIRED", page)
        self.assertIn("BLOCKED_REVIEW_PREVIEW", page)
        self.assertNotIn("STRUCTURALLY_COMPLETE", page)
        proc = subprocess.run(
            [
                sys.executable, str(CLI), "show",
                "--workspace", ws,
                "--draft-id", created["draft_id"],
                "--revision", "1",
            ],
            cwd=str(REPO),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        reopened = json.loads(proc.stdout)
        self.assertEqual(reopened["validation_status"], "LOCAL_DRAFT_UNRESOLVED_REQUIRED")
        self.assertEqual(reopened["review_preview"], "BLOCKED_REVIEW_PREVIEW")
        v2 = edit_draft(ws, created["draft_id"], 1, _body(title="Quiet breath before desk work v2"))
        self.assertEqual(v2["validation_status"], "LOCAL_DRAFT_UNRESOLVED_REQUIRED")
        self.assertEqual(v2["revision"], 2)

    def test_r2_path_boundary(self):
        ws = _workspace()
        captured = capture_source(ws, FIXTURE, SOURCE_ID, "synthetic-operator", create_workspace=True)
        created = create_draft(ws, SOURCE_ID, _body())
        edited = edit_draft(ws, created["draft_id"], 1, _body(title="Quiet breath before desk work v2"))
        self.assertEqual(edited["revision"], 2)
        self.assertEqual(edited["source_sha256"], captured["sha256"])
        self.assertEqual(edited["validation_status"], "LOCAL_DRAFT_UNRESOLVED_REQUIRED")
        shown = load_revision(ws, created["draft_id"], 2)
        self.assertEqual(shown["content_digest"], edited["content_digest"])
        receipt = write_report(ws, created["draft_id"], 2, "authoring-r2.html")
        self.assertEqual(receipt["status"], "RENDERED")
        proc = subprocess.run(
            [
                sys.executable, str(CLI), "show",
                "--workspace", ws,
                "--draft-id", created["draft_id"],
                "--revision", "2",
            ],
            cwd=str(REPO),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        reopened = json.loads(proc.stdout)
        self.assertEqual(reopened["draft_id"], created["draft_id"])
        self.assertEqual(reopened["content_digest"], edited["content_digest"])

        with tempfile.TemporaryDirectory(prefix="kdb-authoring-r2-") as raw:
            outside = Path(raw) / "outside-init"
            self.assertFalse(outside.exists())
            with self.assertRaises(AuthoringError) as init_err:
                capture_source(
                    outside, FIXTURE, "LOCAL_TEST_A", "synthetic-operator",
                    create_workspace=True,
                )
            self.assertEqual(init_err.exception.code, "WORKSPACE_OUTSIDE_DEMO")
            self.assertFalse(outside.exists())
            self.assertFalse((Path(raw) / "outside-init").exists())

            ws_rev = _workspace()
            capture_source(ws_rev, FIXTURE, SOURCE_ID, "synthetic-operator", create_workspace=True)
            draft_rev = create_draft(ws_rev, SOURCE_ID, _body())
            revisions = DEMO / ws_rev / "drafts" / draft_rev["draft_id"] / "revisions"
            outside_rev = Path(raw) / "revisions-out"
            revisions.rename(outside_rev)
            revisions.symlink_to(outside_rev)
            self.assertFalse((outside_rev / "2.json").exists())
            with self.assertRaises(AuthoringError) as edit_err:
                edit_draft(ws_rev, draft_rev["draft_id"], 1, _body(title="Quiet breath before desk work v2"))
            self.assertEqual(edit_err.exception.code, "SYMLINK_DENIED")
            self.assertFalse((outside_rev / "2.json").exists())
            with self.assertRaises(AuthoringError) as show_err:
                load_revision(ws_rev, draft_rev["draft_id"], 1)
            self.assertEqual(show_err.exception.code, "SYMLINK_DENIED")
            with self.assertRaises(AuthoringError) as render_err:
                write_report(ws_rev, draft_rev["draft_id"], 1, "authoring-r2-leak.html")
            self.assertEqual(render_err.exception.code, "SYMLINK_DENIED")
            meta = json.loads(
                (DEMO / ws_rev / "drafts" / draft_rev["draft_id"] / "meta.json").read_text(encoding="utf-8")
            )
            self.assertEqual(meta["head_revision"], 1)
            self.assertFalse((DEMO / ws_rev / "reports" / "authoring-r2-leak.html").exists())

            ws_fb = _workspace()
            capture_source(ws_fb, FIXTURE, SOURCE_ID, "synthetic-operator", create_workspace=True)
            draft_fb = create_draft(ws_fb, SOURCE_ID, _body())
            feed = DEMO / ws_fb / "drafts" / draft_fb["draft_id"] / "feedback"
            outside_feed = Path(raw) / "feedback-out"
            feed.rename(outside_feed)
            feed.symlink_to(outside_feed)
            before = set(outside_feed.glob("*"))
            with self.assertRaises(AuthoringError) as fb_dir_err:
                add_feedback(ws_fb, draft_fb["draft_id"], 1, "Clarify that this is not a medical protocol.")
            self.assertEqual(fb_dir_err.exception.code, "SYMLINK_DENIED")
            self.assertEqual(set(outside_feed.glob("*")), before)
            with self.assertRaises(AuthoringError) as fb_load_err:
                load_revision(ws_fb, draft_fb["draft_id"], 1)
            self.assertEqual(fb_load_err.exception.code, "SYMLINK_DENIED")

            ws_leaf = _workspace()
            capture_source(ws_leaf, FIXTURE, SOURCE_ID, "synthetic-operator", create_workspace=True)
            draft_leaf = create_draft(ws_leaf, SOURCE_ID, _body())
            recorded = add_feedback(
                ws_leaf, draft_leaf["draft_id"], 1, "Clarify that this is not a medical protocol.",
            )
            leaf = DEMO / ws_leaf / "drafts" / draft_leaf["draft_id"] / "feedback" / f"{recorded['feedback_id']}.json"
            outside_leaf = Path(raw) / "feedback-leaf.json"
            outside_leaf.write_text('{"leaked":true}\n', encoding="utf-8")
            leaf.unlink()
            leaf.symlink_to(outside_leaf)
            with self.assertRaises(AuthoringError) as leaf_err:
                load_revision(ws_leaf, draft_leaf["draft_id"], 1)
            self.assertEqual(leaf_err.exception.code, "SYMLINK_DENIED")
            self.assertEqual(outside_leaf.read_text(encoding="utf-8"), '{"leaked":true}\n')


if __name__ == "__main__":
    unittest.main()
