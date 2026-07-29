import importlib.util
import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "Tools" / "validate_manifest.py"
SPEC = importlib.util.spec_from_file_location("validate_manifest", MODULE_PATH)
assert SPEC and SPEC.loader
validate_manifest = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(validate_manifest)


class ManifestValidationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        fixture_path = ROOT / "Tests" / "fixtures" / "sample_manifest.json"
        cls.fixture = json.loads(fixture_path.read_text(encoding="utf-8"))

    def test_fixture_is_valid_mcp_v1_with_unity_overrides(self):
        validate_manifest.validate_manifest(self.fixture)

    def test_schema_version_must_be_exact_v1(self):
        payload = json.loads(json.dumps(self.fixture))
        payload["schema_version"] = "1.0"
        with self.assertRaises(validate_manifest.ManifestError):
            validate_manifest.validate_manifest(payload)

    def test_canonical_required_artifacts_are_required(self):
        payload = json.loads(json.dumps(self.fixture))
        del payload["artifacts"]
        with self.assertRaises(validate_manifest.ManifestError):
            validate_manifest.validate_manifest(payload)

    def test_unity_values_must_not_be_top_level(self):
        payload = json.loads(json.dumps(self.fixture))
        payload["unity"] = payload["consumer_overrides"]["unity"]
        with self.assertRaises(validate_manifest.ManifestError):
            validate_manifest.validate_manifest(payload)

    def test_absolute_artifact_path_is_rejected(self):
        payload = json.loads(json.dumps(self.fixture))
        payload["artifacts"][0]["path"] = "/tmp/asset.glb"
        with self.assertRaises(validate_manifest.ManifestError):
            validate_manifest.validate_manifest(payload)

    def test_artifact_hash_has_no_prefix(self):
        payload = json.loads(json.dumps(self.fixture))
        payload["artifacts"][0]["sha256"] = "sha256:" + payload["artifacts"][0]["sha256"]
        with self.assertRaises(validate_manifest.ManifestError):
            validate_manifest.validate_manifest(payload)

    def test_unity_overrides_are_required_for_this_consumer(self):
        payload = json.loads(json.dumps(self.fixture))
        del payload["consumer_overrides"]["unity"]["prefab_path"]
        with self.assertRaises(validate_manifest.ManifestError):
            validate_manifest.validate_manifest(payload)


if __name__ == "__main__":
    unittest.main()
