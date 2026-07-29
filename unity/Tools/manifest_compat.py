#!/usr/bin/env python3
"""Migrate the previous local Unity manifest shape to MCP asset_manifest v1."""

from __future__ import annotations

import argparse
import copy
import json
import re
from pathlib import Path
from typing import Any


LEGACY_VERSION = "1.0"
SHA256 = re.compile(r"^[A-Fa-f0-9]{64}$")


def _legacy_sha256(value: Any) -> str | None:
    if not isinstance(value, str) or not value.startswith("sha256:"):
        return None
    digest = value.removeprefix("sha256:")
    return digest if SHA256.fullmatch(digest) else None


def legacy_v0_to_v1(payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict) or payload.get("schema_version") != LEGACY_VERSION:
        raise ValueError("input is not the legacy Unity manifest v0 shape")
    for key in ("asset_id", "source", "coordinate_system", "unity"):
        if key not in payload:
            raise ValueError(f"legacy manifest is missing {key}")

    legacy_source = copy.deepcopy(payload["source"])
    legacy_unity = copy.deepcopy(payload["unity"])
    glb_path = legacy_source.get("glb")
    if not isinstance(glb_path, str) or not glb_path:
        raise ValueError("legacy source.glb must be a non-empty path")

    glb_artifact: dict[str, Any] = {
        "id": "legacy_processed_glb",
        "kind": "mesh",
        "role": "processed_mesh",
        "path": glb_path,
        "media_type": "model/gltf-binary",
    }
    digest = _legacy_sha256(legacy_source.get("sha256"))
    if digest is not None:
        glb_artifact["sha256"] = digest

    output: dict[str, Any] = {
        "schema_version": "1.0.0",
        "asset_id": payload["asset_id"],
        "revision": 1,
        "category": payload.get("category", "unknown"),
        "stage": payload.get("stage", "processed"),
        "source": {
            "legacy_source": legacy_source,
        },
        "coordinate_system": copy.deepcopy(payload["coordinate_system"]),
        "artifacts": [glb_artifact],
        "consumer_overrides": {
            "unity": {
                "model_path": legacy_unity["model_path"],
                "prefab_path": legacy_unity["prefab_path"],
                "material_policy": legacy_unity["material_policy"],
                "collider": legacy_unity["collider"],
                "animator_controller_path": legacy_unity.get("animator_controller_path", ""),
            }
        },
    }
    if "materials" in payload:
        output["materials"] = {"legacy_materials": copy.deepcopy(payload["materials"])}
    if "animations" in payload:
        output["rigging"] = {"legacy_animations": copy.deepcopy(payload["animations"])}
    return output


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("legacy_manifest", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    payload = json.loads(args.legacy_manifest.read_text(encoding="utf-8"))
    migrated = legacy_v0_to_v1(payload)
    encoded = json.dumps(migrated, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.write_text(encoded, encoding="utf-8")
    else:
        print(encoded, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
