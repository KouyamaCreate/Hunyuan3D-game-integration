import importlib.util
import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


compat = load_module("manifest_compat", ROOT / "Tools" / "manifest_compat.py")
validator = load_module("validate_manifest", ROOT / "Tools" / "validate_manifest.py")


class ManifestCompatibilityTests(unittest.TestCase):
    def test_legacy_shape_migrates_to_v1_and_validates(self):
        legacy = {
            "schema_version": "1.0",
            "asset_id": "legacy_prop",
            "source": {
                "glb": "assets/legacy_prop/processed/legacy_prop.glb",
                "sha256": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            },
            "coordinate_system": {"unit": "meter", "forward": "+Z", "up": "+Y"},
            "unity": {
                "model_path": "Assets/Imported/legacy_prop/legacy_prop.fbx",
                "prefab_path": "Assets/Generated/Prefabs/legacy_prop.prefab",
                "material_policy": "manifest_or_default",
                "collider": "box",
                "animator_controller_path": "",
            },
            "materials": [],
            "animations": [],
        }

        migrated = compat.legacy_v0_to_v1(legacy)

        validator.validate_manifest(migrated)
        self.assertEqual(migrated["schema_version"], "1.0.0")
        self.assertNotIn("unity", migrated)
        self.assertEqual(
            migrated["consumer_overrides"]["unity"]["prefab_path"],
            legacy["unity"]["prefab_path"],
        )
        self.assertEqual(migrated["artifacts"][0]["sha256"], "a" * 64)


if __name__ == "__main__":
    unittest.main()
