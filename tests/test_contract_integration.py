from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
MCP_ROOT = Path(
    os.environ.get(
        "HUNYUAN3D_MCP_ROOT",
        str(PROJECT_ROOT.parent / "Hunyuan-mcp-webui"),
    )
)
MCP_SCHEMA = MCP_ROOT / "schemas/v1/asset_manifest.schema.json"
SNAPSHOT_SCHEMA = PROJECT_ROOT / "schemas/asset_manifest.schema.json"
SHARED_FIXTURE = PROJECT_ROOT / "tests/fixtures/canonical_asset_manifest.json"
UNITY_VALIDATOR = PROJECT_ROOT / "unity/Tools/validate_manifest.py"


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def load_unity_validator():
    spec = importlib.util.spec_from_file_location("unity_manifest_validator", UNITY_VALIDATOR)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load Unity validator: {UNITY_VALIDATOR}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ContractIntegrationTests(unittest.TestCase):
    def test_canonical_schema_snapshot_matches_mcp_source_of_truth(self):
        self.assertTrue(SNAPSHOT_SCHEMA.is_file(), f"schema snapshot is missing: {SNAPSHOT_SCHEMA}")
        if not MCP_SCHEMA.is_file():
            self.skipTest(
                "MCP source repository is not available; the committed consumer snapshot is tested independently"
            )
        self.assertEqual(load_json(SNAPSHOT_SCHEMA), load_json(MCP_SCHEMA))

    def test_same_fixture_is_accepted_by_threejs_and_unity_consumers(self):
        fixture = load_json(SHARED_FIXTURE)
        unity_validator = load_unity_validator()
        unity_validator.validate_manifest(fixture)

        node_script = """
import fs from 'node:fs';
import { normalizeAssetManifest, validateAssetManifest } from './threejs/src/manifest.js';

const fixture = JSON.parse(fs.readFileSync(0, 'utf8'));
const validation = validateAssetManifest(fixture);
const normalized = normalizeAssetManifest(fixture);
process.stdout.write(JSON.stringify({
  validation,
  asset_id: normalized.asset_id,
  artifact_path: normalized.artifacts[0].path,
  threejs_source: normalized.consumerOverrides.source ?? null,
}));
"""
        completed = subprocess.run(
            ["node", "--input-type=module", "-e", node_script],
            cwd=PROJECT_ROOT,
            input=json.dumps(fixture),
            text=True,
            capture_output=True,
            check=False,
        )
        self.assertEqual(
            completed.returncode,
            0,
            msg=f"Three.js consumer process failed:\n{completed.stderr}",
        )
        threejs_result = json.loads(completed.stdout)
        self.assertTrue(threejs_result["validation"]["valid"], threejs_result["validation"])
        self.assertEqual(threejs_result["asset_id"], fixture["asset_id"])
        self.assertEqual(threejs_result["artifact_path"], fixture["artifacts"][0]["path"])
        self.assertEqual(threejs_result["threejs_source"], fixture["consumer_overrides"]["threejs"]["source"])
        self.assertEqual(fixture["consumer_overrides"]["unity"]["model_path"].split("/", 1)[0], "Assets")


if __name__ == "__main__":
    unittest.main()
