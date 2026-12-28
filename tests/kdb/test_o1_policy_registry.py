"""Targeted inactive registry checks; no hosted or operational authority."""
import copy
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services/kdb"))
from o1_policy_registry import FileStore, Registry, RegistryError

DATA = (ROOT / "docs/kdb/sc01_o1_intake_registry_candidate_v1.json").read_bytes()


class RegistryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = FileStore(self.tmp.name)
        self.registry = Registry(self.store)

    def tearDown(self):
        self.tmp.cleanup()

    def test_registration_replay_restart_and_withdrawal(self):
        self.assertEqual(self.registry.register(DATA)["status"], "REGISTERED_INACTIVE")
        self.assertEqual(self.registry.register(DATA)["status"], "EXACT_REPLAY")
        changed = json.loads(DATA); changed["source"]["title"] = "changed"
        with self.assertRaisesRegex(RegistryError, "REGISTRATION_CONFLICT"):
            self.registry.register(json.dumps(changed).encode())
        env = dict(os.environ, PYTHONPATH=str(ROOT / "services/kdb"), PYTHONDONTWRITEBYTECODE="1")
        out = subprocess.check_output([sys.executable, "-c",
            "import json,sys; from o1_policy_registry import Registry,FileStore; print(json.dumps(Registry(FileStore(sys.argv[1])).verify()))",
            self.tmp.name], env=env, text=True)
        self.assertEqual(json.loads(out)["status"], "REGISTERED_INACTIVE")
        before = self.store.read("registration.json")
        self.assertEqual(self.registry.withdraw()["status"], "WITHDRAWN_INACTIVE")
        self.assertEqual(before, self.store.read("registration.json"))
        with self.assertRaises(RegistryError):
            self.registry.register(DATA)

    def test_tampering_mismatches_and_unknown_values_fail(self):
        obj = json.loads(DATA)
        variants = []
        for path, value in [(("source", "sha256"), "0"*64), (("operation", "command"), "O2"),
                            (("operation", "proposed_wire_purpose"), "OTHER"),
                            (("operation", "tenant_scope"), "*"),
                            (("source_class_mapping", "proposed_wire_class"), "LICENSED_DOCUMENT")]:
            c = copy.deepcopy(obj); c[path[0]][path[1]] = value; variants.append(c)
        c = copy.deepcopy(obj); c["unknown"] = True; variants.append(c)
        c = copy.deepcopy(obj); c["operation"]["purpose_aliases"] = ["other"]; variants.append(c)
        for c in variants:
            with self.subTest(candidate=c):
                with self.assertRaises(RegistryError):
                    self.registry.register(json.dumps(c).encode())
        for raw in (b'{', b'{"a":1,"a":2}', DATA + b' '):
            with self.assertRaises(RegistryError):
                self.registry.register(raw)

    def test_record_conflict_corruption_and_activation_deny(self):
        self.registry.register(DATA)
        self.assertEqual(self.registry.activate({"decision": "ALLOW", "tenant": "forged"})["decision"], "DENY")
        path = Path(self.tmp.name) / "registration.json"
        path.write_text('{"state":"REGISTERED_INACTIVE","state":"ALLOW"}')
        self.assertEqual(self.registry.verify()["decision"], "DENY")
        with self.assertRaises(RegistryError):
            self.registry.register(DATA)

    def test_verify_denies_registration_and_withdrawal_read_errors(self):
        self.registry.register(DATA)
        store = self.store
        class FailingRead:
            def __init__(self, fail_on):
                self.fail_on = fail_on
            def read(self, name):
                if name == self.fail_on:
                    raise PermissionError("private path must not escape")
                return store.read(name)
        for name in ("registration.json", "withdrawal.json"):
            with self.subTest(name=name):
                self.assertEqual(Registry(FailingRead(name)).verify(),
                                 {"status": "STORE_UNAVAILABLE", "decision": "DENY"})

    def test_schema_matches_generated_record(self):
        import jsonschema
        self.registry.register(DATA)
        schema = json.loads((ROOT / "contracts/kdb/o1_policy_registry.schema.json").read_text())
        record = json.loads(self.store.read("registration.json"))
        jsonschema.Draft202012Validator.check_schema(schema)
        jsonschema.validate(record, schema)
        record["unknown"] = True
        with self.assertRaises(jsonschema.ValidationError):
            jsonschema.validate(record, schema)


if __name__ == "__main__":
    unittest.main()
