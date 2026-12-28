"""Load-downgrade definitions from pinned PD01/PA05 contracts. No PD01 replay."""
from __future__ import annotations

import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "services" / "kdb"))
import offline_protocol_load_downgrade as load_mod  # noqa: E402
from offline_protocol_load_downgrade import protocol_load_stages  # noqa: E402

MODULE = REPO / "services/kdb/offline_protocol_load_downgrade.py"
PD01 = {
    "protocol_id": "0d010000-0000-4000-8000-000000000009",
    "protocol_version_id": "0d010000-0000-4000-8000-000000000010",
    "content_hash": "5393b2bdb7e8af010b795f740cd79d2adc419ab734d745d03a09db066c23eae8",
}
PA05 = {
    "protocol_id": "05000000-0000-4000-8000-000000000009",
    "protocol_version_id": "05000000-0000-4000-8000-000000000010",
    "content_hash": "f1a8594e8976c89f1e5c028870c3d3764a7a5423473cd8635448d7f6d8cc6574",
}


class ProtocolLoadDowngradeTest(unittest.TestCase):
    def test_pd01_ideal_only_no_dropped_step(self):
        before = json.loads(
            (REPO / "tests/kdb/fixtures/pd01_morning_checkin_detail_contract.v1.json").read_text()
        )
        result = protocol_load_stages(PD01)
        self.assertEqual(result["decision"], "DEFINED")
        self.assertEqual(result["personal_values"], "ABSENT")
        self.assertEqual(result["admission"], "NOT_ADMITTED")
        self.assertEqual(result["duration_basis"], "ABSENT")
        self.assertEqual(result["stages"]["IDEAL"]["title"], "Morgen-Check-in")
        self.assertEqual(
            result["stages"]["IDEAL"]["steps"],
            ["Notiere eine Priorität für heute."],
        )
        self.assertEqual(result["stages"]["IDEAL"]["required"], result["stages"]["IDEAL"]["steps"])
        self.assertEqual(result["stages"]["STANDARD"]["status"], "PROTOCOL_OPEN")
        self.assertEqual(result["stages"]["MINIMAL"]["status"], "PROTOCOL_OPEN")
        self.assertEqual(result["stages"]["STANDARD"]["duration"], "UNKNOWN")
        after = json.loads(
            (REPO / "tests/kdb/fixtures/pd01_morning_checkin_detail_contract.v1.json").read_text()
        )
        self.assertEqual(before, after)

    def test_pa05_version_pin_only_not_filled_from_pd01(self):
        result = protocol_load_stages(PA05)
        self.assertEqual(result["decision"], "DEFINED")
        self.assertEqual(result["stages"]["IDEAL"]["note"], "VERSION_PIN_ONLY")
        self.assertEqual(result["stages"]["IDEAL"]["steps"], [])
        self.assertEqual(result["stages"]["IDEAL"]["steps_status"], "UNKNOWN")
        self.assertIsNone(result["stages"]["IDEAL"]["title"])
        self.assertEqual(result["stages"]["STANDARD"]["status"], "PROTOCOL_OPEN")
        self.assertEqual(result["stages"]["MINIMAL"]["status"], "PROTOCOL_OPEN")
        self.assertNotEqual(result["identity"]["content_hash"], PD01["content_hash"])

    def test_unknown_protocol_is_open_not_invented(self):
        result = protocol_load_stages({
            "protocol_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "protocol_version_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
        })
        self.assertEqual(result["decision"], "PROTOCOL_OPEN")
        self.assertEqual(result["reason"], "PROTOCOL_NOT_IN_PINNED_CATALOG")
        for stage in ("IDEAL", "STANDARD", "MINIMAL"):
            self.assertEqual(result["stages"][stage]["status"], "PROTOCOL_OPEN")
            self.assertEqual(result["stages"][stage]["duration"], "UNKNOWN")

    def test_no_latest_substitution_or_hash_mix(self):
        mixed = protocol_load_stages({
            "protocol_id": PD01["protocol_id"],
            "protocol_version_id": PA05["protocol_version_id"],
        })
        self.assertEqual(mixed["decision"], "ABSTAIN")
        self.assertEqual(mixed["reason"], "VERSION_MISMATCH_NO_SUBSTITUTION")
        bad_hash = protocol_load_stages({
            **PD01,
            "content_hash": PA05["content_hash"],
        })
        self.assertEqual(bad_hash["decision"], "ABSTAIN")
        self.assertEqual(bad_hash["reason"], "DIGEST_MISMATCH")

    def test_personal_values_forbidden_and_cli_immutable(self):
        denied = protocol_load_stages({**PD01, "personal_values": {"BODY": 4}})
        self.assertEqual(denied["decision"], "ABSTAIN")
        self.assertEqual(denied["reason"], "PERSONAL_VALUES_FORBIDDEN")
        query = REPO / "tests/kdb/fixtures/pd01_morning_checkin_detail_contract.v1.json"
        payload = copy.deepcopy(PD01)
        raw = subprocess.check_output(
            [sys.executable, str(MODULE), str(query)],
            stderr=subprocess.STDOUT,
        )
        # CLI expects a query file, not the contract. Invalid extra keys -> ABSTAIN.
        self.assertEqual(json.loads(raw)["decision"], "ABSTAIN")
        with tempfile.TemporaryDirectory() as raw_dir:
            tmp = Path(raw_dir) / "query.json"
            tmp.write_text(json.dumps(payload), encoding="utf-8")
            ok = json.loads(subprocess.check_output([sys.executable, str(MODULE), str(tmp)]))
        self.assertEqual(ok["decision"], "DEFINED")
        self.assertEqual(ok["identity"]["protocol_id"], PD01["protocol_id"])
        self.assertEqual(ok["validity"], "NOT_VERIFIED")
        self.assertEqual(ok["currentness"], "NOT_VERIFIED")
        self.assertEqual(ok["identity"]["source_hash"], "UNKNOWN")

    def _mutated_pd01(self, **fields):
        data = json.loads(
            (REPO / "tests/kdb/fixtures/pd01_morning_checkin_detail_contract.v1.json").read_text()
        )
        data.update(fields)
        return data

    def _load_with_pd01(self, mutated, query):
        real = load_mod._load_json

        def fake(path):
            if path == load_mod.PD01_CONTRACT:
                return copy.deepcopy(mutated)
            return real(path)

        with patch.object(load_mod, "_load_json", fake):
            return protocol_load_stages(query)

    def test_swapped_source_version_is_not_defined(self):
        mutated = self._mutated_pd01(
            sourceVersionId="0d010000-0000-4000-8000-000000000099",
        )
        result = self._load_with_pd01(mutated, PD01)
        self.assertEqual(result["decision"], "ABSTAIN")
        self.assertEqual(result["reason"], "SOURCE_VERSION_MISMATCH")
        self.assertNotEqual(result["stages"]["IDEAL"].get("status"), "DEFINED")
        self.assertNotEqual(result.get("identity", {}).get("source_version_id"), mutated["sourceVersionId"])

    def test_revoked_source_is_not_defined(self):
        mutated = self._mutated_pd01(rights="REVOKED", lifecycle="WITHDRAWN")
        result = self._load_with_pd01(mutated, PD01)
        self.assertEqual(result["decision"], "ABSTAIN")
        self.assertEqual(result["reason"], "SOURCE_REVOKED")
        self.assertNotEqual(result["stages"]["IDEAL"].get("status"), "DEFINED")

    def test_changed_hash_without_query_hash_is_not_defined(self):
        mutated = self._mutated_pd01(contentHash="a" * 64)
        query = {
            "protocol_id": PD01["protocol_id"],
            "protocol_version_id": PD01["protocol_version_id"],
        }
        result = self._load_with_pd01(mutated, query)
        self.assertEqual(result["decision"], "ABSTAIN")
        self.assertEqual(result["reason"], "DIGEST_MISMATCH")
        self.assertNotEqual(result["stages"]["IDEAL"].get("status"), "DEFINED")
        self.assertNotEqual(result.get("identity", {}).get("content_hash"), "a" * 64)


if __name__ == "__main__":
    unittest.main()
