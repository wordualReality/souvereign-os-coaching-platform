"""LC01 offline consumer lifecycle impact. No SQL, n8n, Hosted, or PIAC."""
from __future__ import annotations

import io
import json
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from copy import deepcopy
from html.parser import HTMLParser
from pathlib import Path

import jsonschema

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "services" / "kdb"))
from offline_consumer_lifecycle_impact import (  # noqa: E402
    BANNER,
    CONTRACT,
    PACKET,
    SCRATCH_ROOT,
    ImpactParseError,
    browser_smoke_html,
    evaluate_impact,
    evaluate_impact_file,
    main,
    parse_impact_json,
    render_impact_html,
    write_impact_outputs,
)

FIXTURE = REPO / "tests" / "kdb" / "fixtures" / "lc01_synthetic_bindings.json"
SCHEMA = REPO / "contracts" / "kdb" / "offline_consumer_lifecycle_impact.schema.json"
SOV_VERSION = "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaaa2"
ARCAVA_VERSION = "bbbbbbbb-cccc-4ddd-8eee-aaaaaaaaaaa2"
SOV_PROTOCOL = "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaaa1"
EVENT_PUB_ARCAVA = "bbbbbbbb-cccc-4ddd-8eee-bbbbbbbbbbb1"
EVENT_WD = "bbbbbbbb-cccc-4ddd-8eee-bbbbbbbbbbb3"
EVENT_SS = "bbbbbbbb-cccc-4ddd-8eee-bbbbbbbbbbb4"
EVENT_FORK = "bbbbbbbb-cccc-4ddd-8eee-bbbbbbbbbbb5"
NEW_VERSION = "bbbbbbbb-cccc-4ddd-8eee-aaaaaaaaaaa9"
FORBIDDEN = ("synthetic://", "owner-authored-fixture", "KNOWLEDGE_INTAKE")


def _load() -> dict:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def _event(event_id: str, kind: str, occurred: str, version_id: str, *, prior=None) -> dict:
    return {
        "lifecycle_event_id": event_id,
        "protocol_version_id": version_id,
        "kind": kind,
        "reason_code": "synthetic-" + kind.lower(),
        "prior_event_id": prior,
        "occurred_at": occurred,
        "recorded_at": occurred,
        "decision_ref": "decision-" + kind.lower(),
    }


def _by_id(report: dict, binding_id: str) -> dict:
    for row in report["rows"]:
        if row["binding_id"] == binding_id:
            return row
    raise AssertionError(binding_id)


class _HtmlGuard(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.tags: list[str] = []
        self.hrefs: list[str] = []
        self.srcs: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.tags.append(tag)
        mapping = dict(attrs)
        href = mapping.get("href")
        src = mapping.get("src")
        if href:
            self.hrefs.append(href)
        if src:
            self.srcs.append(src)


class OfflineConsumerLifecycleImpact(unittest.TestCase):
    def test_a_unchanged_binding_is_test_only_not_allow(self) -> None:
        report = evaluate_impact(_load())
        row = _by_id(report, "bind-sov-stable")
        self.assertEqual(row["disposition"], "UNCHANGED_TEST_ONLY")
        self.assertEqual(row["owner_lane"], "SOV")
        self.assertEqual(row["protocol_version_id"], SOV_VERSION)
        self.assertEqual(row["eligibility_current"], "READ_ELIGIBLE_OFFLINE_ONLY")
        self.assertNotEqual(row["disposition"], "ALLOW")
        self.assertFalse(row["auto_rebind"])
        self.assertIsNone(row["replacement_protocol_version_id"])
        self.assertEqual(report["final_authority"], "NOT_ADMITTED")
        self.assertEqual(report["consumer_write"], "NOT_ADMITTED")

    def test_b_independent_sov_and_arcava_contexts(self) -> None:
        report = evaluate_impact(_load())
        sov = _by_id(report, "bind-sov-stable")
        arcava = _by_id(report, "bind-arcava-revalidate")
        self.assertEqual(sov["disposition"], "UNCHANGED_TEST_ONLY")
        self.assertEqual(arcava["disposition"], "REVIEW_REQUIRED")
        self.assertEqual(arcava["owner_lane"], "ARCAVA")
        self.assertEqual(sov["protocol_version_id"], SOV_VERSION)
        self.assertEqual(arcava["protocol_version_id"], ARCAVA_VERSION)
        self.assertEqual(report["unchanged_count"], 1)
        self.assertEqual(report["review_required_count"], 1)
        self.assertEqual(report["blocked_count"], 0)

    def test_c_revalidation_supersession_withdrawal_and_revoked_rights(self) -> None:
        payload = _load()
        report = evaluate_impact(payload)
        self.assertEqual(_by_id(report, "bind-arcava-revalidate")["disposition"], "REVIEW_REQUIRED")
        self.assertIsNone(_by_id(report, "bind-arcava-revalidate")["replacement_protocol_version_id"])

        superseded = deepcopy(payload)
        superseded["current"]["chains"]["chain-arcava-published"]["lifecycle_events"].append(
            _event(EVENT_SS, "SUPERSEDED", "2026-10-29T12:00:00Z", ARCAVA_VERSION, prior=EVENT_PUB_ARCAVA)
        )
        superseded["current"]["chains"]["chain-arcava-published"]["lifecycle_events"] = [
            superseded["current"]["chains"]["chain-arcava-published"]["lifecycle_events"][0],
            _event(EVENT_SS, "SUPERSEDED", "2026-10-29T12:00:00Z", ARCAVA_VERSION, prior=EVENT_PUB_ARCAVA),
        ]
        ss = evaluate_impact(superseded)
        ss_row = _by_id(ss, "bind-arcava-revalidate")
        self.assertEqual(ss_row["disposition"], "STALE_REVIEW_REQUIRED")
        self.assertEqual(ss_row["reason_code"], "SUPERSEDED")
        self.assertIsNone(ss_row["replacement_protocol_version_id"])
        self.assertFalse(ss_row["auto_rebind"])
        self.assertFalse(ss_row["stale_content_projected"])
        self.assertEqual(_by_id(ss, "bind-sov-stable")["disposition"], "UNCHANGED_TEST_ONLY")

        withdrawn = deepcopy(payload)
        withdrawn["current"]["chains"]["chain-arcava-published"]["lifecycle_events"] = [
            withdrawn["current"]["chains"]["chain-arcava-published"]["lifecycle_events"][0],
            _event(EVENT_WD, "WITHDRAWN", "2026-10-29T12:00:00Z", ARCAVA_VERSION, prior=EVENT_PUB_ARCAVA),
        ]
        wd = evaluate_impact(withdrawn)
        self.assertEqual(_by_id(wd, "bind-arcava-revalidate")["disposition"], "BLOCKED")
        self.assertEqual(_by_id(wd, "bind-arcava-revalidate")["reason_code"], "WITHDRAWN")

        revoked = deepcopy(payload)
        revoked["current"]["chains"]["chain-arcava-published"]["source"]["rights_status"] = "REVOKED"
        rv = evaluate_impact(revoked)
        self.assertEqual(_by_id(rv, "bind-arcava-revalidate")["disposition"], "BLOCKED")
        self.assertEqual(_by_id(rv, "bind-arcava-revalidate")["reason_code"], "REVOKED_SOURCE")
        self.assertEqual(_by_id(rv, "bind-sov-stable")["disposition"], "UNCHANGED_TEST_ONLY")
        for document in (ss, wd, rv):
            blob = json.dumps(document)
            for needle in FORBIDDEN:
                self.assertNotIn(needle, blob)
            self.assertNotIn("canonical_snapshot", blob)
            self.assertEqual(document["db_write"], "NOT_ADMITTED")
            self.assertFalse(document["replacement_issued"])

    def test_d_pin_mismatch_missing_version_tenant_purpose_history_and_json(self) -> None:
        payload = _load()

        hashed = deepcopy(payload)
        hashed["current"]["chains"]["chain-sov-published"]["protocol_version"]["content_sha256"] = "ab" * 32
        mismatch = evaluate_impact(hashed)
        self.assertEqual(_by_id(mismatch, "bind-sov-stable")["disposition"], "BLOCKED")
        self.assertEqual(_by_id(mismatch, "bind-sov-stable")["reason_code"], "IMMUTABLE_PIN_MISMATCH")
        self.assertEqual(_by_id(mismatch, "bind-arcava-revalidate")["protocol_version_id"], ARCAVA_VERSION)

        missing = deepcopy(payload)
        v2 = deepcopy(missing["current"]["chains"]["chain-sov-published"])
        v2["protocol_version"]["protocol_version_id"] = NEW_VERSION
        v2["protocol_version"]["version_no"] = 2
        v2["lifecycle_events"][0]["protocol_version_id"] = NEW_VERSION
        v2["lifecycle_events"][0]["lifecycle_event_id"] = "aaaaaaaa-bbbb-4ccc-8ddd-bbbbbbbbbbb9"
        del missing["current"]["chains"]["chain-sov-published"]
        missing["current"]["chains"]["chain-sov-v2"] = v2
        missed = evaluate_impact(missing)
        missed_row = _by_id(missed, "bind-sov-stable")
        self.assertEqual(missed_row["disposition"], "BLOCKED")
        self.assertEqual(missed_row["reason_code"], "MISSING_CURRENT_VERSION")
        self.assertIsNone(missed_row["replacement_protocol_version_id"])
        self.assertEqual(v2["protocol_version"]["protocol_id"], SOV_PROTOCOL)

        tenant = deepcopy(payload)
        tenant["bindings"][1]["tenant_scope"] = "TENANT_FOREIGN"
        tenant_report = evaluate_impact(tenant)
        tenant_row = _by_id(tenant_report, "bind-sov-stable")
        self.assertEqual(tenant_row["disposition"], "BLOCKED")
        self.assertEqual(tenant_row["reason_code"], "TENANT_PURPOSE_MISMATCH")
        self.assertIsNone(tenant_row["protocol_id"])
        self.assertIsNone(tenant_row["protocol_version_id"])

        purpose = deepcopy(payload)
        purpose["bindings"][1]["purpose"] = "live-execution"
        purpose_report = evaluate_impact(purpose)
        self.assertEqual(_by_id(purpose_report, "bind-sov-stable")["reason_code"], "TENANT_PURPOSE_MISMATCH")

        duplicate = deepcopy(payload)
        duplicate["bindings"].append(deepcopy(duplicate["bindings"][1]))
        dup_report = evaluate_impact(duplicate)
        self.assertEqual(dup_report["deny_code"], "DUPLICATE_BINDING")
        self.assertEqual(dup_report["row_count"], 0)

        malformed = deepcopy(payload)
        malformed["current"]["chains"]["chain-arcava-published"]["lifecycle_events"] = "not-a-list"
        mal_report = evaluate_impact(malformed)
        self.assertEqual(_by_id(mal_report, "bind-arcava-revalidate")["disposition"], "BLOCKED")
        self.assertEqual(_by_id(mal_report, "bind-arcava-revalidate")["reason_code"], "MALFORMED_HISTORY")

        forked = deepcopy(payload)
        events = forked["current"]["chains"]["chain-arcava-published"]["lifecycle_events"]
        events[1] = _event(
            EVENT_FORK, "REVALIDATION_REQUIRED", "2026-10-29T11:00:00Z", ARCAVA_VERSION, prior=EVENT_PUB_ARCAVA
        )
        events.append(
            _event(EVENT_WD, "WITHDRAWN", "2026-10-29T11:30:00Z", ARCAVA_VERSION, prior=EVENT_PUB_ARCAVA)
        )
        fork_report = evaluate_impact(forked)
        self.assertEqual(_by_id(fork_report, "bind-arcava-revalidate")["disposition"], "BLOCKED")
        self.assertEqual(_by_id(fork_report, "bind-arcava-revalidate")["reason_code"], "FORKED_HISTORY")

        truncated = deepcopy(payload)
        truncated["current"]["chains"]["chain-arcava-published"]["lifecycle_events"] = []
        trunc_report = evaluate_impact(truncated)
        self.assertEqual(_by_id(trunc_report, "bind-arcava-revalidate")["reason_code"], "TRUNCATED_HISTORY")

        stale = deepcopy(payload)
        stale["current"]["chains"]["chain-sov-published"]["lifecycle_events"][0]["occurred_at"] = (
            "2026-10-29T09:00:00Z"
        )
        stale_report = evaluate_impact(stale)
        self.assertEqual(_by_id(stale_report, "bind-sov-stable")["reason_code"], "STALE_PRIOR_EVENT")

        with self.assertRaises(ImpactParseError) as exc:
            parse_impact_json("{")
        self.assertEqual(exc.exception.code, "MALFORMED_JSON")

        with self.assertRaises(ImpactParseError) as exc:
            parse_impact_json('{"contract":"kdb.lc01.consumer-impact.v1","contract":"dup"}')
        self.assertEqual(exc.exception.code, "DUPLICATE_JSON_KEY")

        rights_first = deepcopy(payload)
        rights_first["current"]["chains"]["chain-arcava-published"]["source"]["rights_status"] = "REVOKED"
        ranked = evaluate_impact(rights_first)
        self.assertEqual(_by_id(ranked, "bind-arcava-revalidate")["reason_code"], "REVOKED_SOURCE")
        self.assertEqual(_by_id(ranked, "bind-arcava-revalidate")["disposition"], "BLOCKED")
        self.assertNotEqual(_by_id(ranked, "bind-arcava-revalidate")["disposition"], "REVIEW_REQUIRED")

        cross = deepcopy(payload)
        cross["current"]["chains"]["chain-sov-published"]["source"]["tenant_scope"] = "TENANT_FOREIGN"
        cross_report = evaluate_impact(cross)
        self.assertEqual(cross_report["deny_code"], "TENANT_SCOPE_MISMATCH")
        self.assertEqual(cross_report["rows"], [])

    def test_e_deterministic_schema_html_redaction_and_escape(self) -> None:
        payload = _load()
        first = evaluate_impact(payload)
        shuffled = deepcopy(payload)
        shuffled["bindings"] = list(reversed(shuffled["bindings"]))
        shuffled["current"]["chains"] = {
            key: shuffled["current"]["chains"][key]
            for key in reversed(list(shuffled["current"]["chains"]))
        }
        second = evaluate_impact(shuffled)
        self.assertEqual(first["report_sha256"], second["report_sha256"])
        self.assertEqual([row["binding_id"] for row in first["rows"]], ["bind-arcava-revalidate", "bind-sov-stable"])

        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator.check_schema(schema)
        jsonschema.validate(first, schema)

        page = render_impact_html(first)
        self.assertIn(BANNER, page)
        self.assertIn("row_count 2", page)
        self.assertIn("unchanged_count 1", page)
        self.assertIn("review_required_count 1", page)
        self.assertIn("UNCHANGED_TEST_ONLY", page)
        self.assertIn("REVIEW_REQUIRED", page)
        for needle in FORBIDDEN:
            self.assertNotIn(needle, page)
        guard = _HtmlGuard()
        guard.feed(page)
        self.assertNotIn("script", guard.tags)
        self.assertNotIn("form", guard.tags)
        self.assertNotIn("iframe", guard.tags)
        self.assertNotIn("link", guard.tags)
        self.assertNotIn("img", guard.tags)
        self.assertEqual(guard.hrefs, [])
        self.assertEqual(guard.srcs, [])
        self.assertNotIn("http://", page)
        self.assertNotIn("https://", page)

        hostile = deepcopy(payload)
        hostile_mod = '<script>alert(1)</script><img src=x onerror=alert(1)>'
        hostile["bindings"][1]["owning_module_ref"] = hostile_mod
        hostile["baseline"]["chains"]["chain-sov-published"]["protocol"]["owning_module_ref"] = hostile_mod
        hostile["current"]["chains"]["chain-sov-published"]["protocol"]["owning_module_ref"] = hostile_mod
        hostile_report = evaluate_impact(hostile)
        hostile_html = render_impact_html(hostile_report)
        self.assertNotIn("<script", hostile_html)
        self.assertNotIn("<img", hostile_html)
        self.assertIn("&lt;script&gt;", hostile_html)
        self.assertIn("&lt;img src=x onerror=alert(1)&gt;", hostile_html)
        hostile_guard = _HtmlGuard()
        hostile_guard.feed(hostile_html)
        self.assertNotIn("script", hostile_guard.tags)
        self.assertNotIn("img", hostile_guard.tags)
        self.assertEqual(hostile_guard.srcs, [])
        blob = json.dumps(first)
        for needle in FORBIDDEN:
            self.assertNotIn(needle, blob)
        self.assertNotIn("canonical_snapshot", blob)
        self.assertNotIn("external_locator", blob)
        self.assertNotIn("rights_basis", blob)

    def test_e_browser_smoke_existing_p23_tooling_or_not_run(self) -> None:
        report = evaluate_impact(_load())
        with tempfile.TemporaryDirectory(prefix="kdb-lc01-html-") as raw:
            page = Path(raw) / "impact.html"
            page.write_text(render_impact_html(report), encoding="utf-8")
            try:
                result = browser_smoke_html(page)
            except ImpactParseError as exc:
                self.assertIn(exc.code, {"BROWSER_UNAVAILABLE", "BROWSER_SMOKE_NOT_VERIFIED"})
                return
            self.assertEqual(result["browser_smoke"], "PASS")
            self.assertEqual(result["final_authority"], "NOT_ADMITTED")

    def test_f_fixture_file_and_cli_scratch_outputs(self) -> None:
        from_file = evaluate_impact_file(FIXTURE)
        self.assertEqual(from_file["packet"], PACKET)
        self.assertEqual(from_file["contract"], CONTRACT)
        self.assertEqual(from_file["row_count"], 2)
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        jsonschema.validate(from_file, schema)

        SCRATCH_ROOT.mkdir(parents=True, exist_ok=True)
        scratch_cli = tempfile.mkdtemp(prefix="kdb-lc01-cli-", dir=str(SCRATCH_ROOT))
        try:
            json_out = Path(scratch_cli) / "impact.json"
            html_out = Path(scratch_cli) / "impact.html"
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = main(
                    [
                        str(FIXTURE.relative_to(REPO)),
                        "--json-out",
                        str(json_out),
                        "--html-out",
                        str(html_out),
                    ]
                )
            self.assertEqual(code, 0)
            stdout_report = json.loads(buf.getvalue())
            saved = json.loads(json_out.read_text(encoding="utf-8"))
            self.assertEqual(saved["report_sha256"], from_file["report_sha256"])
            self.assertEqual(stdout_report["report_sha256"], from_file["report_sha256"])
            html_text = html_out.read_text(encoding="utf-8")
            self.assertIn(BANNER, html_text)
            self.assertIn("UNCHANGED_TEST_ONLY", html_text)
            self.assertIn("REVIEW_REQUIRED", html_text)
            with redirect_stdout(io.StringIO()):
                retry = main(
                    [
                        str(FIXTURE.relative_to(REPO)),
                        "--json-out",
                        str(json_out),
                        "--html-out",
                        str(html_out),
                    ]
                )
            self.assertEqual(retry, 2)
        finally:
            shutil.rmtree(scratch_cli, ignore_errors=True)

        inside = REPO / "docs" / "kdb" / "m01" / ".lc01-should-not-write.json"
        html_inside = Path(tempfile.gettempdir()) / "lc01-inside.html"
        try:
            with redirect_stdout(io.StringIO()):
                code = main(
                    [
                        str(FIXTURE.relative_to(REPO)),
                        "--json-out",
                        str(inside),
                        "--html-out",
                        str(html_inside),
                    ]
                )
            self.assertEqual(code, 2)
            self.assertFalse(inside.exists())
            self.assertFalse(html_inside.exists())
        finally:
            if inside.exists():
                inside.unlink()

        with redirect_stdout(io.StringIO()) as denied:
            network = main(
                [
                    "https://example.invalid/lc01.json",
                    "--json-out",
                    str(Path(tempfile.gettempdir()) / "lc01-denied.json"),
                    "--html-out",
                    str(Path(tempfile.gettempdir()) / "lc01-denied.html"),
                ]
            )
        self.assertEqual(network, 2)
        self.assertNotIn("/tmp", denied.getvalue())
        self.assertNotIn("https://", denied.getvalue())

        outside_json = Path(tempfile.gettempdir()) / "lc01-outside.json"
        outside_html = Path(tempfile.gettempdir()) / "lc01-outside.html"
        with redirect_stdout(io.StringIO()):
            outside = main(
                [
                    str(FIXTURE.relative_to(REPO)),
                    "--json-out",
                    str(outside_json),
                    "--html-out",
                    str(outside_html),
                ]
            )
        self.assertEqual(outside, 2)
        self.assertFalse(outside_json.exists())
        self.assertFalse(outside_html.exists())

        same = Path(scratch_cli if False else SCRATCH_ROOT) / "r1-same-path.json"
        with redirect_stdout(io.StringIO()):
            same_code = main(
                [
                    str(FIXTURE.relative_to(REPO)),
                    "--json-out",
                    str(same),
                    "--html-out",
                    str(same),
                ]
            )
        self.assertEqual(same_code, 2)
        self.assertFalse(same.exists())

        scratch_write = tempfile.mkdtemp(prefix="kdb-lc01-write-", dir=str(SCRATCH_ROOT))
        try:
            paths = write_impact_outputs(
                from_file, Path(scratch_write) / "a.json", Path(scratch_write) / "b.html"
            )
            self.assertTrue(Path(paths["json_out"]).is_file())
            self.assertTrue(Path(paths["html_out"]).is_file())
        finally:
            shutil.rmtree(scratch_write, ignore_errors=True)

    def test_r1_f1_lineage_rights_and_canonical_pin(self) -> None:
        payload = _load()
        swapped = deepcopy(payload)
        new_source_version = "aaaaaaaa-bbbb-4ccc-8ddd-222222222229"
        swapped["current"]["chains"]["chain-sov-published"]["source_version"]["source_version_id"] = (
            new_source_version
        )
        swapped["current"]["chains"]["chain-sov-published"]["candidate_revision"][
            "source_version_id"
        ] = new_source_version
        swapped_report = evaluate_impact(swapped)
        self.assertEqual(_by_id(swapped_report, "bind-sov-stable")["disposition"], "BLOCKED")
        self.assertEqual(_by_id(swapped_report, "bind-sov-stable")["reason_code"], "IMMUTABLE_PIN_MISMATCH")
        self.assertEqual(_by_id(swapped_report, "bind-arcava-revalidate")["disposition"], "REVIEW_REQUIRED")

        rights_hash = deepcopy(payload)
        rights_hash["current"]["chains"]["chain-sov-published"]["source_version"][
            "rights_snapshot_sha256"
        ] = "ab" * 32
        rights_report = evaluate_impact(rights_hash)
        self.assertEqual(_by_id(rights_report, "bind-sov-stable")["reason_code"], "IMMUTABLE_PIN_MISMATCH")
        self.assertNotEqual(_by_id(rights_report, "bind-sov-stable")["disposition"], "UNCHANGED_TEST_ONLY")

        snapshot = deepcopy(payload)
        snapshot["current"]["chains"]["chain-sov-published"]["protocol_version"]["canonical_snapshot"] = {
            "title": "mutated-title"
        }
        snap_report = evaluate_impact(snapshot)
        self.assertEqual(_by_id(snap_report, "bind-sov-stable")["reason_code"], "IMMUTABLE_PIN_MISMATCH")
        self.assertNotIn("mutated-title", json.dumps(snap_report))
        self.assertNotIn("canonical_snapshot", json.dumps(snap_report))

        revoked = deepcopy(payload)
        revoked["current"]["chains"]["chain-sov-published"]["source"]["rights_status"] = "REVOKED"
        revoked["current"]["chains"]["chain-sov-published"]["protocol_version"]["canonical_snapshot"] = {
            "title": "also-mutated"
        }
        ranked = evaluate_impact(revoked)
        self.assertEqual(_by_id(ranked, "bind-sov-stable")["reason_code"], "REVOKED_SOURCE")

    def test_r1_f2_history_catalog_and_baseline_validity(self) -> None:
        payload = _load()
        recorded = deepcopy(payload)
        recorded["current"]["chains"]["chain-sov-published"]["lifecycle_events"][0]["recorded_at"] = (
            "2026-10-29T10:05:00Z"
        )
        recorded_report = evaluate_impact(recorded)
        self.assertEqual(_by_id(recorded_report, "bind-sov-stable")["reason_code"], "STALE_PRIOR_EVENT")
        self.assertNotEqual(_by_id(recorded_report, "bind-sov-stable")["disposition"], "UNCHANGED_TEST_ONLY")

        junk = deepcopy(payload)
        junk["baseline"]["chains"]["chain-sov-published"]["lifecycle_events"].append("not-an-event")
        junk_report = evaluate_impact(junk)
        self.assertEqual(_by_id(junk_report, "bind-sov-stable")["reason_code"], "MALFORMED_HISTORY")
        self.assertNotEqual(_by_id(junk_report, "bind-sov-stable")["disposition"], "UNCHANGED_TEST_ONLY")

        empty = deepcopy(payload)
        empty["baseline"]["chains"]["chain-sov-published"]["lifecycle_events"] = []
        empty_report = evaluate_impact(empty)
        self.assertEqual(_by_id(empty_report, "bind-sov-stable")["reason_code"], "MALFORMED_HISTORY")
        self.assertNotEqual(_by_id(empty_report, "bind-sov-stable")["disposition"], "UNCHANGED_TEST_ONLY")

        shuffled = deepcopy(payload)
        events = shuffled["current"]["chains"]["chain-arcava-published"]["lifecycle_events"]
        shuffled["current"]["chains"]["chain-arcava-published"]["lifecycle_events"] = list(reversed(events))
        shuffled_report = evaluate_impact(shuffled)
        self.assertEqual(shuffled_report["report_sha256"], evaluate_impact(payload)["report_sha256"])
        self.assertEqual(_by_id(shuffled_report, "bind-arcava-revalidate")["disposition"], "REVIEW_REQUIRED")

        duplicate = deepcopy(payload)
        duplicate["current"]["chains"]["chain-sov-dup"] = deepcopy(
            duplicate["current"]["chains"]["chain-sov-published"]
        )
        dup_report = evaluate_impact(duplicate)
        self.assertEqual(dup_report["deny_code"], "DUPLICATE_PROTOCOL_VERSION")
        self.assertEqual(dup_report["rows"], [])

    def test_r1_f3_nested_tenant_redaction_and_purpose(self) -> None:
        payload = _load()
        nested = deepcopy(payload)
        nested["current"]["chains"]["chain-sov-published"]["source_version"]["tenant_scope"] = "TENANT_FOREIGN"
        nested_report = evaluate_impact(nested)
        self.assertEqual(nested_report["deny_code"], "TENANT_SCOPE_MISMATCH")
        self.assertEqual(nested_report["rows"], [])
        self.assertNotIn("TENANT_FOREIGN", json.dumps(nested_report))

        candidate = deepcopy(payload)
        candidate["baseline"]["chains"]["chain-arcava-published"]["candidate_revision"][
            "tenant_scope"
        ] = "TENANT_FOREIGN"
        cand_report = evaluate_impact(candidate)
        self.assertEqual(cand_report["deny_code"], "TENANT_SCOPE_MISMATCH")
        self.assertEqual(cand_report["row_count"], 0)

        purpose = deepcopy(payload)
        purpose["bindings"][1]["purpose"] = "live-execution"
        purpose_report = evaluate_impact(purpose)
        purpose_row = _by_id(purpose_report, "bind-sov-stable")
        self.assertEqual(purpose_row["reason_code"], "TENANT_PURPOSE_MISMATCH")
        self.assertIsNone(purpose_row["purpose"])
        self.assertIsNone(purpose_row["protocol_id"])
        self.assertIsNone(purpose_row["protocol_version_id"])
        self.assertNotIn("live-execution", json.dumps(purpose_report))

        foreign_envelope = deepcopy(payload)
        foreign_envelope["expected_tenant_scope"] = "TENANT_OTHER"
        foreign_report = evaluate_impact(foreign_envelope)
        self.assertEqual(foreign_report["deny_code"], "TENANT_SCOPE_MISMATCH")
        self.assertEqual(foreign_report["rows"], [])


if __name__ == "__main__":
    unittest.main()
