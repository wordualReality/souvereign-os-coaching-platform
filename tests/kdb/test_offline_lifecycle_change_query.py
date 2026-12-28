"""LC03 offline CT-KDB-006 change query. No SQL, n8n, Hosted, or PIAC."""
from __future__ import annotations

import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from copy import deepcopy
from pathlib import Path

import jsonschema

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "services" / "kdb"))
from offline_lifecycle_change_query import (  # noqa: E402
    CONTRACT,
    EXIT_INPUT,
    PACKET,
    SCRATCH_ROOT,
    _TOKEN_STORE,
    advance_query_clock,
    default_query,
    evaluate_change_query,
    main,
    page_sequence,
    reset_query_session,
)
from offline_lifecycle_signal_pack import evaluate_signal_pack  # noqa: E402

FIXTURE = REPO / "tests" / "kdb" / "fixtures" / "lc02_synthetic_lifecycle_signals.json"
SCHEMA = REPO / "contracts" / "kdb" / "offline_lifecycle_change_query.schema.json"
ARCAVA_PROTOCOL = "bbbbbbbb-cccc-4ddd-8eee-aaaaaaaaaaa1"
ARCAVA_VERSION = "bbbbbbbb-cccc-4ddd-8eee-aaaaaaaaaaa2"
SOV_PROTOCOL = "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaaa1"
SOV_VERSION = "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaaa2"
EV_REVAL = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaa1"
EV_SS = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaa2"
EV_WD = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaa3"
EV_RR = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaa4"
EV_IN = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaa5"
ORDERED = [EV_REVAL, EV_SS, EV_WD, EV_RR, EV_IN]
FORBIDDEN = ("synthetic://", "owner-authored-fixture", "KNOWLEDGE_INTAKE", "canonical_snapshot")
ARCAVA_EXACT = {
    "namespace": "KDB",
    "object_type": "CanonicalKnowledgeItem",
    "id": ARCAVA_PROTOCOL,
    "version_id": ARCAVA_VERSION,
}
SOV_EXACT = {
    "namespace": "KDB",
    "object_type": "CanonicalKnowledgeItem",
    "id": SOV_PROTOCOL,
    "version_id": SOV_VERSION,
}


def _load() -> dict:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def _q(**kwargs: object) -> dict:
    return default_query(
        query_id="cccccccc-dddd-4eee-8fff-aaaaaaaaad01",
        correlation_id="cccccccc-dddd-4eee-8fff-aaaaaaaaad02",
        **kwargs,  # type: ignore[arg-type]
    )


def _ids(result: dict) -> list[str]:
    return [item["event_id"] for item in result["payload"]["events"]]


class OfflineLifecycleChangeQueryTests(unittest.TestCase):
    def setUp(self) -> None:
        reset_query_session()

    def test_paged_union_stable_cursor_checkpoint_not_past_unread(self) -> None:
        fixture = _load()
        first = evaluate_change_query(_q(page_size=2), fixture)
        self.assertIsNone(first["deny_code"])
        self.assertEqual(_ids(first), [EV_REVAL, EV_SS])
        self.assertEqual(first["completeness"], "PARTIAL")
        self.assertNotEqual(first["payload"]["next_change_token"], "")
        cursor = first["next_cursor"]
        repeat = evaluate_change_query(_q(page_size=2, cursor=cursor), fixture)
        second = evaluate_change_query(_q(page_size=2, cursor=cursor), fixture)
        self.assertEqual(_ids(repeat), [EV_WD, EV_RR])
        self.assertEqual(_ids(second), [EV_WD, EV_RR])
        self.assertEqual(repeat["receipt_sha256"], second["receipt_sha256"])
        self.assertEqual(second["completeness"], "PARTIAL")
        third = evaluate_change_query(_q(page_size=2, cursor=second["next_cursor"]), fixture)
        self.assertEqual(_ids(third), [EV_IN])
        self.assertEqual(third["completeness"], "COMPLETE")
        self.assertNotIn("next_cursor", third)
        union = _ids(first) + _ids(second) + _ids(third)
        self.assertEqual(union, ORDERED)
        self.assertEqual(len(set(union)), 5)
        pack = evaluate_signal_pack(fixture)
        self.assertEqual(pack["omitted"][0]["protocol_version_id"], SOV_VERSION)
        resumed = evaluate_change_query(
            _q(page_size=2, change_token=first["payload"]["next_change_token"]),
            fixture,
        )
        self.assertEqual(_ids(resumed)[0], EV_WD)
        self.assertNotEqual(first["payload"]["next_change_token"], third["payload"]["next_change_token"])
        self.assertEqual(first["source_high_watermark"], third["source_high_watermark"])
        self.assertNotEqual(first["payload"]["next_change_token"], first["source_high_watermark"])

    def test_source_filter_empty_scope_foreign_malformed_duplicates(self) -> None:
        fixture = _load()
        filtered = evaluate_change_query(_q(page_size=2, source_refs=[ARCAVA_EXACT]), fixture)
        self.assertEqual(_ids(filtered), [EV_REVAL])
        self.assertEqual(filtered["completeness"], "COMPLETE")
        empty = evaluate_change_query(_q(page_size=2, source_refs=[]), fixture)
        self.assertEqual(empty["event_count"], 0)
        self.assertEqual(empty["completeness"], "EMPTY")
        self.assertEqual(empty["payload"]["events"], [])
        omitted = evaluate_change_query(_q(page_size=2, source_refs=[SOV_EXACT]), fixture)
        self.assertEqual(omitted["payload"]["events"], [])
        self.assertEqual(omitted["completeness"], "EMPTY")
        foreign = _q(page_size=2)
        foreign["tenant_scope"] = "TENANT_SYNTH_B"
        self.assertEqual(evaluate_change_query(foreign, fixture)["deny_code"], "TENANT_SCOPE_MISMATCH")
        unknown = deepcopy(ARCAVA_EXACT)
        unknown["version_id"] = "ffffffff-ffff-4fff-8fff-ffffffffffff"
        self.assertEqual(
            evaluate_change_query(_q(page_size=2, source_refs=[unknown]), fixture)["deny_code"],
            "VALIDATION_FAILED",
        )
        mixed = {"namespace": "KDB", "object_type": "CanonicalKnowledgeVersion", "id": ARCAVA_VERSION}
        self.assertEqual(
            evaluate_change_query(_q(page_size=2, source_refs=[mixed]), fixture)["deny_code"],
            "VALIDATION_FAILED",
        )
        self.assertEqual(
            evaluate_change_query(_q(page_size=2, source_refs=[ARCAVA_EXACT, ARCAVA_EXACT]), fixture)[
                "deny_code"
            ],
            "VALIDATION_FAILED",
        )
        blob = json.dumps(evaluate_change_query(_q(page_size=2, source_refs=[unknown]), fixture))
        for needle in FORBIDDEN:
            self.assertNotIn(needle, blob)

    def test_token_expiry_forgery_mismatch_and_cursor_checkpoint_misuse(self) -> None:
        fixture = _load()
        first = evaluate_change_query(_q(page_size=2), fixture)
        cursor = first["next_cursor"]
        checkpoint = first["payload"]["next_change_token"]
        as_cursor = evaluate_change_query(_q(page_size=2, cursor=checkpoint), fixture)
        self.assertEqual(as_cursor["deny_code"], "VALIDATION_FAILED")
        self.assertEqual(as_cursor["event_count"], 0)
        as_token = evaluate_change_query(_q(page_size=2, change_token=cursor), fixture)
        self.assertEqual(as_token["deny_code"], "VALIDATION_FAILED")
        self.assertEqual(as_token["event_count"], 0)
        both = _q(page_size=2, cursor=cursor, change_token=checkpoint)
        self.assertEqual(evaluate_change_query(both, fixture)["deny_code"], "VALIDATION_FAILED")
        forged = cursor[:-1] + ("0" if cursor[-1] != "0" else "1")
        stale_forged = evaluate_change_query(_q(page_size=2, cursor=forged), fixture)
        self.assertEqual(stale_forged["deny_code"], "STALE")
        self.assertTrue(stale_forged["reconciliation_required"])
        self.assertEqual(stale_forged["payload"]["events"], [])
        wrong_filter = evaluate_change_query(
            _q(page_size=2, cursor=cursor, source_refs=[ARCAVA_EXACT]),
            fixture,
        )
        self.assertEqual(wrong_filter["deny_code"], "STALE")
        self.assertEqual(wrong_filter["payload"]["events"], [])
        newer = deepcopy(fixture)
        newer["resources"][1]["emitted_at"] = "2026-10-30T00:00:00Z"
        snapshot = evaluate_change_query(_q(page_size=2, cursor=cursor), newer)
        self.assertEqual(snapshot["deny_code"], "STALE")
        self.assertTrue(snapshot["reconciliation_required"])
        self.assertEqual(snapshot["payload"]["events"], [])
        _TOKEN_STORE[cursor]["schema_major"] = 2
        schema_stale = evaluate_change_query(_q(page_size=2, cursor=cursor), fixture)
        self.assertEqual(schema_stale["deny_code"], "STALE")
        _TOKEN_STORE[cursor]["schema_major"] = 1
        advance_query_clock(3601)
        expired = evaluate_change_query(_q(page_size=2, cursor=cursor), fixture)
        self.assertEqual(expired["deny_code"], "STALE")
        self.assertEqual(expired["retry_disposition"], "RECONCILE")
        self.assertEqual(expired["event_count"], 0)
        bad_schema = _q(page_size=2)
        bad_schema["schema_version"] = "2.0"
        self.assertEqual(evaluate_change_query(bad_schema, fixture)["deny_code"], "VALIDATION_FAILED")

    def test_event_payloads_preserved_schema_cli_no_rebind(self) -> None:
        fixture = _load()
        pack = evaluate_signal_pack(fixture)
        by_id = {item["event_id"]: item for item in pack["events"]}
        first = evaluate_change_query(_q(page_size=2), fixture)
        second = evaluate_change_query(_q(page_size=2, cursor=first["next_cursor"]), fixture)
        third = evaluate_change_query(_q(page_size=2, cursor=second["next_cursor"]), fixture)
        for event in first["payload"]["events"] + second["payload"]["events"] + third["payload"]["events"]:
            self.assertEqual(event, by_id[event["event_id"]])
        self.assertEqual(by_id[EV_REVAL]["payload"]["new_state"], "REVALIDATION_REQUIRED")
        self.assertEqual(by_id[EV_SS]["payload"]["new_state"], "SUPERSEDED")
        self.assertEqual(by_id[EV_WD]["payload"]["new_state"], "WITHDRAWN")
        self.assertEqual(by_id[EV_RR]["payload"]["rights_state"], "REVOKED")
        self.assertFalse(first["auto_rebind"])
        self.assertEqual(first["consumer_write"], "NOT_ADMITTED")
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator.check_schema(schema)
        jsonschema.validate(first, schema)
        jsonschema.validate(second, schema)
        jsonschema.validate(third, schema)
        jsonschema.validate(evaluate_change_query(_q(page_size=2, source_refs=[]), fixture), schema)
        blob = json.dumps(first) + json.dumps(second) + json.dumps(third)
        for needle in FORBIDDEN:
            self.assertNotIn(needle, blob)

        SCRATCH_ROOT.mkdir(parents=True, exist_ok=True)
        scratch = tempfile.mkdtemp(prefix="kdb-lc03-cli-", dir=str(SCRATCH_ROOT))
        receipt_out = Path(scratch) / "page_sequence.json"
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = main(
                [
                    str(FIXTURE.relative_to(REPO)),
                    "--receipt-out",
                    str(receipt_out),
                ]
            )
        self.assertEqual(code, 0)
        sequence = json.loads(receipt_out.read_text(encoding="utf-8"))
        jsonschema.validate(sequence, schema)
        self.assertEqual(sequence["packet"], PACKET)
        self.assertEqual(sequence["contract"], CONTRACT)
        self.assertEqual(sequence["union_event_ids"], ORDERED)
        self.assertEqual(sequence["page_count"], 3)
        self.assertEqual([len(page["payload"]["events"]) for page in sequence["pages"]], [2, 2, 1])
        self.assertEqual(sequence["omitted_unchanged_version_ids"], [SOV_VERSION])
        self.assertFalse(sequence["auto_rebind"])
        stdout = json.loads(buf.getvalue())
        self.assertEqual(stdout["sequence_sha256"], sequence["sequence_sha256"])
        again = evaluate_change_query(_q(page_size=2), fixture)
        self.assertEqual(_ids(again), [EV_REVAL, EV_SS])

    def test_r1_null_tokens_canonical_filter_denied_sequence(self) -> None:
        fixture = _load()
        null_cursor = _q(page_size=2)
        null_cursor["projection_or_resource"]["page"]["cursor"] = None
        denied_cursor = evaluate_change_query(null_cursor, fixture)
        self.assertEqual(denied_cursor["deny_code"], "VALIDATION_FAILED")
        self.assertEqual(denied_cursor["event_count"], 0)
        self.assertEqual(denied_cursor["payload"]["events"], [])
        self.assertEqual(denied_cursor["payload"]["next_change_token"], "")
        self.assertNotIn("next_cursor", denied_cursor)

        null_token = _q(page_size=2)
        null_token["projection_or_resource"]["change_token"] = None
        denied_token = evaluate_change_query(null_token, fixture)
        self.assertEqual(denied_token["deny_code"], "VALIDATION_FAILED")
        self.assertEqual(denied_token["event_count"], 0)
        self.assertEqual(denied_token["payload"]["events"], [])
        self.assertEqual(denied_token["payload"]["next_change_token"], "")

        pack = evaluate_signal_pack(fixture)
        three = [item["payload"]["canonical_ref"] for item in pack["events"][:3]]
        first = evaluate_change_query(_q(page_size=1, source_refs=three), fixture)
        self.assertIsNone(first["deny_code"])
        self.assertEqual(_ids(first), [EV_REVAL])
        resumed = evaluate_change_query(
            _q(page_size=1, cursor=first["next_cursor"], source_refs=list(reversed(three))),
            fixture,
        )
        self.assertIsNone(resumed["deny_code"])
        self.assertEqual(_ids(resumed), [EV_SS])
        shrunk = evaluate_change_query(
            _q(page_size=1, cursor=first["next_cursor"], source_refs=three[:2]),
            fixture,
        )
        self.assertEqual(shrunk["deny_code"], "STALE")
        self.assertEqual(shrunk["event_count"], 0)

        empty_scope = evaluate_change_query(_q(page_size=2, source_refs=[]), fixture)
        self.assertIsNone(empty_scope["deny_code"])
        self.assertEqual(empty_scope["completeness"], "EMPTY")

        denied_seq = page_sequence({})
        self.assertEqual(denied_seq["deny_code"], "SNAPSHOT_UNTRUSTED")
        self.assertEqual(denied_seq["union_event_ids"], [])
        self.assertTrue(all(page["event_count"] == 0 for page in denied_seq["pages"]))
        self.assertNotIn("COMPLETE", {page.get("completeness") for page in denied_seq["pages"]})

        hostile = FIXTURE.parent / "lc03_r1_invalid_empty_query.json"
        self.assertFalse(hostile.exists())
        SCRATCH_ROOT.mkdir(parents=True, exist_ok=True)
        scratch = tempfile.mkdtemp(prefix="kdb-lc03-r1-cli-", dir=str(SCRATCH_ROOT))
        receipt_out = Path(scratch) / "page_sequence-r1-denied.json"
        try:
            hostile.write_text("{}\n", encoding="utf-8")
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = main([str(hostile.relative_to(REPO)), "--receipt-out", str(receipt_out)])
            self.assertEqual(code, EXIT_INPUT)
            stdout = json.loads(buf.getvalue())
            self.assertEqual(stdout["parse_error"], "SNAPSHOT_UNTRUSTED")
            written = json.loads(receipt_out.read_text(encoding="utf-8"))
            self.assertEqual(written["deny_code"], "SNAPSHOT_UNTRUSTED")
            self.assertEqual(written["union_event_ids"], [])
        finally:
            hostile.unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
