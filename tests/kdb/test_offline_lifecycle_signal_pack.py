"""LC02 offline EV-KDB-001 signal pack and replay oracle. No SQL, n8n, Hosted, or PIAC."""
from __future__ import annotations

import io
import json
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from copy import deepcopy
from pathlib import Path

import jsonschema

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "services" / "kdb"))
from offline_lifecycle_signal_pack import (  # noqa: E402
    CONTRACT,
    EVENT_FAMILY,
    EVENT_FAMILY_NAME,
    PACKET,
    SCRATCH_ROOT,
    SignalParseError,
    _sha,
    evaluate_signal_pack,
    evaluate_signal_pack_file,
    main,
    parse_signal_json,
    replay_oracle,
    replay_pack,
)

FIXTURE = REPO / "tests" / "kdb" / "fixtures" / "lc02_synthetic_lifecycle_signals.json"
SCHEMA = REPO / "contracts" / "kdb" / "offline_lifecycle_signal_pack.schema.json"
SOV_VERSION = "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaaa2"
ARCAVA_VERSION = "bbbbbbbb-cccc-4ddd-8eee-aaaaaaaaaaa2"
ARCAVA_PROTOCOL = "bbbbbbbb-cccc-4ddd-8eee-aaaaaaaaaaa1"
SS_VERSION = "cccccccc-dddd-4eee-8fff-100000000002"
SS_REPL = "cccccccc-dddd-4eee-8fff-100000000003"
WD_VERSION = "cccccccc-dddd-4eee-8fff-200000000002"
RR_VERSION = "cccccccc-dddd-4eee-8fff-300000000002"
IN_VERSION = "cccccccc-dddd-4eee-8fff-400000000002"
EV_REVAL = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaa1"
EV_SS = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaa2"
EV_WD = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaa3"
EV_RR = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaa4"
EV_IN = "cccccccc-dddd-4eee-8fff-aaaaaaaaaaa5"
FORBIDDEN = ("synthetic://", "owner-authored-fixture", "KNOWLEDGE_INTAKE")


def _load() -> dict:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def _by_event(pack: dict, event_id: str) -> dict:
    for item in pack["events"]:
        if item["event_id"] == event_id:
            return item
    raise AssertionError(event_id)


def _effect(pack: dict, event_id: str) -> dict:
    for item in pack["consumer_effects"]:
        if item["event_id"] == event_id:
            return item
    raise AssertionError(event_id)


def _outcome(receipt: dict, event_id: str | None, outcome: str) -> dict:
    for item in receipt["records"]:
        if item["event_id"] == event_id and item["outcome"] == outcome:
            return item
    raise AssertionError((event_id, outcome, receipt["records"]))


class OfflineLifecycleSignalPackTests(unittest.TestCase):
    def test_pack_normative_fields_and_lc01_coherence(self) -> None:
        pack = evaluate_signal_pack(_load())
        self.assertIsNone(pack["deny_code"])
        self.assertEqual(pack["packet"], PACKET)
        self.assertEqual(pack["contract"], CONTRACT)
        self.assertEqual(pack["event_family"], EVENT_FAMILY)
        self.assertEqual(pack["event_family_name"], EVENT_FAMILY_NAME)
        self.assertEqual(pack["outbox"], "NOT_EMITTED")
        self.assertEqual(pack["final_authority"], "NOT_ADMITTED")
        self.assertEqual(pack["execution"], "NON_EXECUTABLE")
        self.assertEqual(pack["snapshot_authority"], "SNAPSHOT_UNTRUSTED")
        self.assertEqual(pack["event_count"], 5)
        self.assertEqual(pack["omitted_count"], 1)
        omitted = pack["omitted"][0]
        self.assertEqual(omitted["protocol_version_id"], SOV_VERSION)
        self.assertEqual(omitted["omit_reason"], "UNCHANGED_NO_EVENT")
        reval = _by_event(pack, EV_REVAL)
        self.assertEqual(reval["event_type"], EVENT_FAMILY)
        self.assertEqual(reval["producer"], "KDB")
        self.assertEqual(reval["producer_namespace"], "KDB")
        self.assertEqual(reval["resource_ref"]["id"], ARCAVA_VERSION)
        self.assertEqual(reval["payload"]["canonical_ref"]["id"], ARCAVA_PROTOCOL)
        self.assertEqual(reval["payload"]["canonical_ref"]["version_id"], ARCAVA_VERSION)
        self.assertEqual(reval["payload"]["previous_state"], "PUBLISHED")
        self.assertEqual(reval["payload"]["new_state"], "REVALIDATION_REQUIRED")
        self.assertEqual(reval["aggregate_revision"], 2)
        self.assertEqual(reval["payload"]["lifecycle_revision"], 2)
        self.assertEqual(reval["schema_version"], "1.0")
        ids = [item["event_id"] for item in pack["events"]]
        self.assertEqual(ids, sorted(ids))
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        jsonschema.Draft202012Validator.check_schema(schema)
        jsonschema.validate(pack, schema)

    def test_three_lifecycle_examples_plus_rights_no_rebind(self) -> None:
        pack = evaluate_signal_pack(_load())
        self.assertEqual(_effect(pack, EV_REVAL)["disposition"], "REVIEW_REQUIRED")
        self.assertEqual(_effect(pack, EV_SS)["disposition"], "STALE_REVIEW_REQUIRED")
        self.assertEqual(_effect(pack, EV_WD)["disposition"], "BLOCKED")
        self.assertEqual(_effect(pack, EV_RR)["disposition"], "BLOCKED")
        self.assertEqual(_effect(pack, EV_RR)["reason_code"], "REVOKED_SOURCE")
        self.assertEqual(_by_event(pack, EV_RR)["payload"]["previous_state"], "PUBLISHED")
        self.assertEqual(_by_event(pack, EV_RR)["payload"]["new_state"], "PUBLISHED")
        self.assertEqual(_by_event(pack, EV_RR)["payload"]["rights_state"], "REVOKED")
        ss_effect = _effect(pack, EV_SS)
        self.assertEqual(ss_effect["replacement_ref"]["version_id"], SS_REPL)
        self.assertFalse(ss_effect["auto_rebind"])
        self.assertEqual(ss_effect["consumer_write"], "NOT_ADMITTED")
        self.assertFalse(pack["replacement_issued"])
        self.assertFalse(pack["auto_rebind"])
        self.assertEqual(pack["consumer_write"], "NOT_ADMITTED")
        blob = json.dumps(pack)
        for needle in FORBIDDEN:
            self.assertNotIn(needle, blob)
        self.assertNotIn("canonical_snapshot", blob)
        self.assertNotIn("external_locator", blob)

    def test_replay_duplicate_conflict_unsupported_gap_stale_mismatch(self) -> None:
        pack = evaluate_signal_pack(_load())
        baseline = replay_pack(pack)
        jsonschema.validate(baseline, json.loads(SCHEMA.read_text(encoding="utf-8")))
        applied = [row for row in baseline["records"] if row["outcome"] == "APPLIED"]
        self.assertEqual(len(applied), 5)
        self.assertTrue(all(row["payload_included"] is False for row in baseline["records"]))

        duplicate = replay_oracle(
            pack["events"] + pack["events"],
            watermarks=pack["resource_watermarks"],
        )
        self.assertEqual(sum(1 for row in duplicate["records"] if row["outcome"] == "DUPLICATE_NO_EFFECT"), 5)

        conflict_src = deepcopy(_by_event(pack, EV_WD))
        conflict_src["payload"]["new_state"] = "SUPERSEDED"
        conflict = replay_oracle(
            pack["events"] + [conflict_src],
            watermarks=pack["resource_watermarks"],
        )
        _outcome(conflict, EV_WD, "QUARANTINE")
        self.assertEqual(
            _outcome(conflict, EV_WD, "QUARANTINE")["reason_code"],
            "CONFLICTING_SOURCE_FACT",
        )

        unsupported_src = deepcopy(_by_event(pack, EV_IN))
        unsupported_src["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa01"
        unsupported_src["schema_version"] = "2.0"
        unsupported = replay_oracle(
            pack["events"] + [unsupported_src],
            watermarks=pack["resource_watermarks"],
        )
        _outcome(unsupported, unsupported_src["event_id"], "UNSUPPORTED")

        wd_marks = [
            item for item in pack["resource_watermarks"] if item["resource_ref"]["id"] == WD_VERSION
        ]
        gap_src = deepcopy(_by_event(pack, EV_WD))
        gap_src["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa02"
        gap_src["aggregate_revision"] = 3
        gap_src["payload"]["lifecycle_revision"] = 3
        gap = replay_oracle([gap_src], watermarks=wd_marks)
        _outcome(gap, gap_src["event_id"], "RECONCILIATION_REQUIRED")

        reconciled = replay_oracle(
            [gap_src],
            watermarks=wd_marks,
            reconciliation_receipts=[
                {
                    "kind": "SYNTHETIC_RECONCILIATION_RECEIPT",
                    "producer_namespace": "KDB",
                    "resource_ref": {
                        "namespace": "KDB",
                        "object_type": "CanonicalKnowledgeVersion",
                        "id": WD_VERSION,
                    },
                    "canonical_ref": {
                        "namespace": "KDB",
                        "object_type": "CanonicalKnowledgeItem",
                        "id": "cccccccc-dddd-4eee-8fff-200000000001",
                        "version_id": WD_VERSION,
                    },
                    "from_revision": 1,
                    "to_revision": 3,
                    "previous_state": "PUBLISHED",
                    "rights_state": "ADMITTED",
                    "reason_codes": ["TEST_ONLY_GAP_RECONCILED"],
                }
            ],
        )
        self.assertEqual(reconciled["records"][0]["outcome"], "RECONCILED")
        _outcome(reconciled, gap_src["event_id"], "APPLIED")

        stale_src = deepcopy(_by_event(pack, EV_SS))
        stale_src["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa03"
        stale_src["aggregate_revision"] = 1
        stale_src["payload"]["lifecycle_revision"] = 1
        stale = replay_oracle(pack["events"] + [stale_src], watermarks=pack["resource_watermarks"])
        _outcome(stale, stale_src["event_id"], "STALE_NO_ROLLBACK")

        equal_src = deepcopy(_by_event(pack, EV_SS))
        equal_src["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa04"
        equal_src["payload"]["reason_codes"] = ["OTHER_FACT"]
        equal = replay_oracle(pack["events"] + [equal_src], watermarks=pack["resource_watermarks"])
        equal_row = _outcome(equal, equal_src["event_id"], "QUARANTINE")
        self.assertEqual(equal_row["reason_code"], "EQUAL_REVISION_CONFLICTING_FACT")

        mismatch_src = deepcopy(_by_event(pack, EV_SS))
        mismatch_src["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa05"
        mismatch_src["resource_ref"] = {
            "namespace": "KDB",
            "object_type": "CanonicalKnowledgeVersion",
            "id": IN_VERSION,
        }
        mismatch = replay_oracle(pack["events"] + [mismatch_src], watermarks=pack["resource_watermarks"])
        mismatch_row = _outcome(mismatch, mismatch_src["event_id"], "REJECTED")
        self.assertEqual(mismatch_row["reason_code"], "VERSION_MISMATCH")
        in_applied = [row for row in mismatch["records"] if row["event_id"] == EV_IN and row["outcome"] == "APPLIED"]
        self.assertEqual(len(in_applied), 1)

    def test_fail_closed_malformed_unknown_cross_scope_unregistered_no_leak(self) -> None:
        pack = evaluate_signal_pack(_load())
        malformed = deepcopy(_by_event(pack, EV_REVAL))
        malformed.pop("event_id")
        malformed["payload"]["canonical_snapshot"] = "synthetic://secret"
        malformed["payload"]["locator"] = "owner-authored-fixture"
        unknown = deepcopy(_by_event(pack, EV_REVAL))
        unknown["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa06"
        unknown["event_type"] = "EV-ARC-001"
        cross = deepcopy(_by_event(pack, EV_REVAL))
        cross["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa07"
        cross["tenant_scope"] = "TENANT_SYNTH_B"
        unregistered = deepcopy(_by_event(pack, EV_REVAL))
        unregistered["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa08"
        unregistered["resource_ref"] = {
            "namespace": "KDB",
            "object_type": "CanonicalKnowledgeVersion",
            "id": SOV_VERSION,
        }
        unregistered["payload"]["canonical_ref"]["id"] = "aaaaaaaa-bbbb-4ccc-8ddd-aaaaaaaaaaa1"
        unregistered["payload"]["canonical_ref"]["version_id"] = SOV_VERSION
        unregistered["payload"]["previous_state"] = "PUBLISHED"
        unregistered["payload"]["new_state"] = "PUBLISHED"
        unregistered["payload"]["rights_state"] = "ADMITTED"
        unregistered["aggregate_revision"] = 2
        unregistered["payload"]["lifecycle_revision"] = 2
        receipt = replay_oracle(
            [malformed, unknown, cross, unregistered],
            watermarks=pack["resource_watermarks"],
        )
        reasons = {row["reason_code"] for row in receipt["records"]}
        self.assertIn("MALFORMED_EVENT", reasons)
        self.assertIn("UNKNOWN_EVENT_TYPE", reasons)
        self.assertIn("TENANT_SCOPE_MISMATCH", reasons)
        self.assertIn("UNREGISTERED_TRANSITION", reasons)
        blob = json.dumps(receipt)
        for needle in FORBIDDEN:
            self.assertNotIn(needle, blob)
        self.assertNotIn("canonical_snapshot", blob)
        self.assertNotIn("synthetic://secret", blob)
        self.assertTrue(all(row["payload_included"] is False for row in receipt["records"]))

        hostile = _load()
        hostile["resources"][0]["auto_rebind"] = True
        denied = evaluate_signal_pack(hostile)
        self.assertEqual(denied["deny_code"], "UNTRUSTED_CLAIM")
        self.assertEqual(denied["event_count"], 0)

        unknown_kind = _load()
        unknown_kind["resources"][2]["new_state"] = "ARCHIVED"
        self.assertEqual(evaluate_signal_pack(unknown_kind)["deny_code"], "INVALID_RESOURCE")

    def test_deterministic_hash_schema_and_cli_scratch(self) -> None:
        first = evaluate_signal_pack(_load())
        shuffled = _load()
        shuffled["resources"] = list(reversed(shuffled["resources"]))
        second = evaluate_signal_pack(shuffled)
        self.assertEqual(first["pack_sha256"], second["pack_sha256"])
        self.assertEqual([item["event_id"] for item in first["events"]], [item["event_id"] for item in second["events"]])
        from_file = evaluate_signal_pack_file(FIXTURE)
        self.assertEqual(from_file["pack_sha256"], first["pack_sha256"])
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        jsonschema.validate(from_file, schema)
        jsonschema.validate(replay_pack(from_file), schema)

        SCRATCH_ROOT.mkdir(parents=True, exist_ok=True)
        scratch_cli = tempfile.mkdtemp(prefix="kdb-lc02-cli-", dir=str(SCRATCH_ROOT))
        try:
            pack_out = Path(scratch_cli) / "pack.json"
            receipt_out = Path(scratch_cli) / "oracle_receipt.json"
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = main(
                    [
                        str(FIXTURE.relative_to(REPO)),
                        "--pack-out",
                        str(pack_out),
                        "--receipt-out",
                        str(receipt_out),
                    ]
                )
            self.assertEqual(code, 0)
            saved = json.loads(pack_out.read_text(encoding="utf-8"))
            receipt = json.loads(receipt_out.read_text(encoding="utf-8"))
            self.assertEqual(saved["pack_sha256"], first["pack_sha256"])
            self.assertEqual(receipt["kind"], "KDB_LIFECYCLE_REPLAY_ORACLE_PREVIEW")
            self.assertEqual(receipt["outbox"], "NOT_EMITTED")
            jsonschema.validate(saved, schema)
            jsonschema.validate(receipt, schema)
            with redirect_stdout(io.StringIO()):
                retry = main(
                    [
                        str(FIXTURE.relative_to(REPO)),
                        "--pack-out",
                        str(pack_out),
                        "--receipt-out",
                        str(receipt_out),
                    ]
                )
            self.assertEqual(retry, 2)
            inside = REPO / "docs" / "kdb" / "m01" / ".lc02-should-not-write.json"
            with redirect_stdout(io.StringIO()):
                blocked = main(
                    [
                        str(FIXTURE.relative_to(REPO)),
                        "--pack-out",
                        str(inside),
                        "--receipt-out",
                        str(Path(scratch_cli) / "other.json"),
                    ]
                )
            self.assertEqual(blocked, 2)
            self.assertFalse(inside.exists())
        finally:
            shutil.rmtree(scratch_cli, ignore_errors=True)

        with self.assertRaises(SignalParseError):
            parse_signal_json("{")

    def test_r1_p1_rights_restoration_blocked(self) -> None:
        pack = evaluate_signal_pack(_load())
        restore = deepcopy(_by_event(pack, EV_RR))
        restore["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa91"
        restore["aggregate_revision"] = 3
        restore["payload"]["lifecycle_revision"] = 3
        restore["payload"]["previous_state"] = "PUBLISHED"
        restore["payload"]["new_state"] = "REVALIDATION_REQUIRED"
        restore["payload"]["rights_state"] = "ADMITTED"
        restore["payload"]["reason_codes"] = ["REVALIDATION_REQUIRED"]
        receipt = replay_oracle(pack["events"] + [restore], watermarks=pack["resource_watermarks"])
        applied = _outcome(receipt, EV_RR, "APPLIED")
        self.assertEqual(applied["consumer_disposition"], "BLOCKED")
        self.assertEqual(applied["reason_code"], "REVOKED_SOURCE")
        denied = _outcome(receipt, restore["event_id"], "REJECTED")
        self.assertEqual(denied["reason_code"], "RIGHTS_RESTORATION_DENIED")
        self.assertIsNone(denied["consumer_disposition"])

        restrict = deepcopy(_by_event(pack, EV_RR))
        restrict["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa93"
        restrict["payload"]["rights_state"] = "RIGHTS_RESTRICTED"
        restrict["payload"]["reason_codes"] = ["RIGHTS_RESTRICTED"]
        restore_restricted = deepcopy(restrict)
        restore_restricted["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa94"
        restore_restricted["aggregate_revision"] = 3
        restore_restricted["payload"]["lifecycle_revision"] = 3
        restore_restricted["payload"]["new_state"] = "REVALIDATION_REQUIRED"
        restore_restricted["payload"]["rights_state"] = "ADMITTED"
        marks = [item for item in pack["resource_watermarks"] if item["resource_ref"]["id"] == RR_VERSION]
        restricted = replay_oracle([restrict, restore_restricted], watermarks=marks)
        self.assertEqual(_outcome(restricted, restrict["event_id"], "APPLIED")["consumer_disposition"], "BLOCKED")
        self.assertEqual(
            _outcome(restricted, restore_restricted["event_id"], "REJECTED")["reason_code"],
            "RIGHTS_RESTORATION_DENIED",
        )

    def test_r1_p2_p3_identity_before_effect(self) -> None:
        pack = evaluate_signal_pack(_load())
        marks = [item for item in pack["resource_watermarks"] if item["resource_ref"]["id"] == WD_VERSION]
        gap = deepcopy(_by_event(pack, EV_WD))
        gap["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa92"
        gap["aggregate_revision"] = 3
        gap["payload"]["lifecycle_revision"] = 3
        conflict = deepcopy(gap)
        conflict["aggregate_revision"] = 2
        conflict["payload"]["lifecycle_revision"] = 2
        conflict["payload"]["new_state"] = "REVALIDATION_REQUIRED"
        held = replay_oracle([gap, conflict], watermarks=marks)
        self.assertEqual(_outcome(held, gap["event_id"], "RECONCILIATION_REQUIRED")["reason_code"], "REVISION_GAP")
        self.assertEqual(_outcome(held, conflict["event_id"], "QUARANTINE")["reason_code"], "CONFLICTING_SOURCE_FACT")

        shifted = deepcopy(_by_event(pack, EV_WD))
        shifted["occurred_at"] = "2026-10-29T23:59:59Z"
        occurred = replay_oracle(pack["events"] + [shifted], watermarks=pack["resource_watermarks"])
        _outcome(occurred, EV_WD, "APPLIED")
        self.assertEqual(_outcome(occurred, EV_WD, "QUARANTINE")["reason_code"], "CONFLICTING_SOURCE_FACT")

        unsupported = deepcopy(_by_event(pack, EV_IN))
        unsupported["schema_version"] = "2.0"
        same_id = replay_oracle(pack["events"] + [unsupported], watermarks=pack["resource_watermarks"])
        _outcome(same_id, EV_IN, "APPLIED")
        held_major = [
            row
            for row in same_id["records"]
            if row["event_id"] == EV_IN and row["outcome"] == "UNSUPPORTED"
        ]
        self.assertEqual(len(held_major), 1)
        self.assertNotEqual(held_major[0]["reason_code"], "DUPLICATE_NO_EFFECT")

    def test_r1_chain_replacement_reconciliation_pack_hash(self) -> None:
        missing = _load()
        missing["resources"][1]["chain"] = None
        missing_report = evaluate_signal_pack(missing)
        self.assertEqual(missing_report["deny_code"], "MISSING_CHAIN")
        self.assertEqual(missing_report["event_count"], 0)
        self.assertEqual(missing_report["omitted_count"], 0)

        swapped = _load()
        swapped["resources"][1]["chain"] = deepcopy(swapped["resources"][5]["chain"])
        swapped_report = evaluate_signal_pack(swapped)
        self.assertEqual(swapped_report["deny_code"], "CHAIN_PROTOCOL_MISMATCH")
        self.assertEqual(swapped_report["event_count"], 0)
        version_only = _load()
        version_only["resources"][1]["chain"]["protocol_version"]["protocol_version_id"] = IN_VERSION
        version_report = evaluate_signal_pack(version_only)
        self.assertEqual(version_report["deny_code"], "CHAIN_VERSION_MISMATCH")
        self.assertEqual(version_report["event_count"], 0)

        foreign = _load()
        for key in ("source", "source_version", "candidate_revision"):
            foreign["resources"][1]["chain"][key]["tenant_scope"] = "TENANT_FOREIGN"
        foreign_report = evaluate_signal_pack(foreign)
        self.assertEqual(foreign_report["deny_code"], "TENANT_SCOPE_MISMATCH")
        self.assertEqual(foreign_report["event_count"], 0)

        pack = evaluate_signal_pack(_load())
        bad_replacement = deepcopy(_by_event(pack, EV_SS))
        bad_replacement["event_id"] = "cccccccc-dddd-4eee-8fff-aaaaaaaaaa95"
        bad_replacement["payload"]["replacement_ref"]["id"] = ARCAVA_PROTOCOL
        replacement = replay_oracle(
            pack["events"] + [bad_replacement],
            watermarks=pack["resource_watermarks"],
        )
        self.assertEqual(
            _outcome(replacement, bad_replacement["event_id"], "REJECTED")["reason_code"],
            "REPLACEMENT_OBJECT_MISMATCH",
        )

        wd_marks = [item for item in pack["resource_watermarks"] if item["resource_ref"]["id"] == WD_VERSION]
        bare = replay_oracle(
            [],
            watermarks=wd_marks,
            reconciliation_receipts=[
                {
                    "kind": "SYNTHETIC_RECONCILIATION_RECEIPT",
                    "producer_namespace": "KDB",
                    "resource_ref": {
                        "namespace": "KDB",
                        "object_type": "CanonicalKnowledgeVersion",
                        "id": WD_VERSION,
                    },
                    "from_revision": 1,
                    "to_revision": 3,
                    "reason_codes": ["TEST_ONLY_GAP_RECONCILED"],
                }
            ],
        )
        self.assertEqual(bare["deny_code"], "INVALID_RECONCILIATION")

        foreign_ns = replay_oracle(
            [],
            watermarks=wd_marks,
            reconciliation_receipts=[
                {
                    "kind": "SYNTHETIC_RECONCILIATION_RECEIPT",
                    "producer_namespace": "KDB",
                    "resource_ref": {
                        "namespace": "SOV",
                        "object_type": "CanonicalKnowledgeVersion",
                        "id": WD_VERSION,
                    },
                    "canonical_ref": {
                        "namespace": "KDB",
                        "object_type": "CanonicalKnowledgeItem",
                        "id": "cccccccc-dddd-4eee-8fff-200000000001",
                        "version_id": WD_VERSION,
                    },
                    "from_revision": 1,
                    "to_revision": 3,
                    "previous_state": "PUBLISHED",
                    "rights_state": "ADMITTED",
                    "reason_codes": ["TEST_ONLY_GAP_RECONCILED"],
                }
            ],
        )
        self.assertEqual(foreign_ns["deny_code"], "FOREIGN_NAMESPACE")

        tampered = deepcopy(pack)
        tampered["events"][0]["payload"]["reason_codes"] = ["TAMPERED"]
        self.assertEqual(replay_pack(tampered)["deny_code"], "PACK_HASH_MISMATCH")
        self.assertEqual(replay_pack({"kind": pack["kind"]})["deny_code"], "INVALID_PACK")

    def test_r2_strict_test_wrapper(self) -> None:
        pack = evaluate_signal_pack(_load())
        receipt = replay_pack(pack)
        self.assertIsNone(receipt["deny_code"])
        self.assertEqual(receipt["record_count"], 5)
        self.assertEqual(sum(1 for row in receipt["records"] if row["outcome"] == "APPLIED"), 5)
        self.assertEqual(
            receipt["receipt_sha256"],
            "9c2a46ea5a993699e6f1f099699b02c965cbe6edd3a04d0834c97072cc41d87f",
        )

        def mutated(**changes: object) -> dict:
            copy = deepcopy(pack)
            copy.update(changes)
            copy["pack_sha256"] = _sha(copy, "pack_sha256")
            return copy

        def denied(payload: dict) -> None:
            result = replay_pack(payload)
            self.assertEqual(result["deny_code"], "INVALID_PACK")
            self.assertEqual(result["record_count"], 0)
            self.assertEqual(result["records"], [])

        denied(mutated(test_only=False))
        denied(mutated(consumer_write="ADMITTED"))
        extra = deepcopy(pack)
        extra["extra_field"] = True
        extra["pack_sha256"] = _sha(extra, "pack_sha256")
        denied(extra)
        denied(mutated(event_count=0))
        denied(mutated(test_only=1))
        denied(mutated(internal_only=1))
        denied(mutated(hosted_verified=True))
        denied(mutated(auto_rebind=True))
        denied(mutated(replacement_issued=True))
        denied(mutated(db_write="ADMITTED"))
        denied(mutated(publication="PUBLISHED"))
        denied(mutated(events=tuple(pack["events"])))
        denied(mutated(omitted=tuple(pack["omitted"])))
        denied(mutated(resource_watermarks=tuple(pack["resource_watermarks"])))
        denied(mutated(consumer_effects=tuple(pack["consumer_effects"])))


if __name__ == "__main__":
    unittest.main()
