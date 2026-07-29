#!/usr/bin/env python3
"""Validate the Unity consumer view of the MCP asset_manifest v1 contract.

The canonical top-level fields intentionally mirror the MCP schema. Unity-only
paths and import policy live under consumer_overrides.unity.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any


SCHEMA_VERSION = "1.0.0"
ASSET_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
SHA256 = re.compile(r"^[A-Fa-f0-9]{64}$")
WINDOWS_ABSOLUTE = re.compile(r"^[A-Za-z]:[\\\\/]")
AXES = {"+X", "+Y", "+Z", "-X", "-Y", "-Z"}
CATEGORIES = {"prop", "character", "environment", "vehicle", "unknown"}
STAGES = {
    "requested",
    "reference_images_generated",
    "shape_generated",
    "textured",
    "processed",
    "rigged",
    "game_imported",
    "qa_passed",
    "failed",
}
ARTIFACT_KINDS = {
    "image",
    "mesh",
    "texture",
    "manifest",
    "qa_report",
    "collider",
    "animation",
    "log",
    "other",
}
TOP_LEVEL_KEYS = {
    "schema_version",
    "asset_id",
    "revision",
    "category",
    "stage",
    "source",
    "coordinate_system",
    "artifacts",
    "mesh",
    "materials",
    "rigging",
    "qa",
    "consumer_overrides",
}
COORDINATE_KEYS = {"unit", "forward", "up"}
ARTIFACT_KEYS = {"id", "kind", "role", "path", "media_type", "sha256", "metadata"}
UNITY_OVERRIDE_KEYS = {
    "model_path",
    "prefab_path",
    "material_policy",
    "collider",
    "animator_controller_path",
}


class ManifestError(ValueError):
    pass


def _require_object(value: Any, name: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ManifestError(f"{name} must be an object")
    return value


def _require_string(value: Any, name: str, *, non_empty: bool = True) -> str:
    if not isinstance(value, str) or (non_empty and not value):
        raise ManifestError(f"{name} must be a string")
    return value


def _require_integer(value: Any, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ManifestError(f"{name} must be an integer")
    return value


def _reject_unknown_keys(value: dict[str, Any], allowed: set[str], name: str) -> None:
    unknown = sorted(set(value) - allowed)
    if unknown:
        raise ManifestError(f"{name} has unknown keys: {', '.join(unknown)}")


def _reject_relative_path_violation(value: str, name: str) -> None:
    if (
        value.startswith(("/", "~", "\\"))
        or WINDOWS_ABSOLUTE.match(value)
        or any(part == ".." for part in re.split(r"[/\\]", value))
    ):
        raise ManifestError(f"{name} must be a relative path without '..': {value}")


def _assets_path(value: Any, name: str, *, allow_empty: bool = False) -> str:
    value = _require_string(value, name, non_empty=not allow_empty)
    if allow_empty and value == "":
        return value
    _reject_relative_path_violation(value, name)
    if not value.startswith("Assets/"):
        raise ManifestError(f"{name} must start with Assets/: {value}")
    return value


def _relative_artifact_path(value: Any, name: str) -> str:
    value = _require_string(value, name)
    _reject_relative_path_violation(value, name)
    return value


def _validate_source(value: Any) -> None:
    source = _require_object(value, "source")
    # The MCP schema permits future source metadata, but validates these known fields.
    if "prompt" in source:
        _require_string(source["prompt"], "source.prompt", non_empty=False)
    if "reference_artifact_ids" in source:
        ids = source["reference_artifact_ids"]
        if not isinstance(ids, list) or any(not isinstance(item, str) for item in ids):
            raise ManifestError("source.reference_artifact_ids must be an array of strings")
    for key in ("models", "licenses"):
        if key in source:
            value_list = source[key]
            if not isinstance(value_list, list) or any(not isinstance(item, dict) for item in value_list):
                raise ManifestError(f"source.{key} must be an array of objects")


def _validate_coordinate_system(value: Any) -> None:
    coordinate = _require_object(value, "coordinate_system")
    _reject_unknown_keys(coordinate, COORDINATE_KEYS, "coordinate_system")
    if coordinate.get("unit") != "meter":
        raise ManifestError("coordinate_system.unit must be meter")
    for axis_name in ("forward", "up"):
        axis = _require_string(coordinate.get(axis_name), f"coordinate_system.{axis_name}")
        if axis not in AXES:
            raise ManifestError(f"invalid coordinate_system.{axis_name}: {axis}")


def _validate_artifacts(value: Any) -> None:
    if not isinstance(value, list):
        raise ManifestError("artifacts must be an array")
    for index, item in enumerate(value):
        artifact = _require_object(item, f"artifacts[{index}]")
        _reject_unknown_keys(artifact, ARTIFACT_KEYS, f"artifacts[{index}]")
        _require_string(artifact.get("id"), f"artifacts[{index}].id")
        kind = _require_string(artifact.get("kind"), f"artifacts[{index}].kind")
        if kind not in ARTIFACT_KINDS:
            raise ManifestError(f"invalid artifacts[{index}].kind: {kind}")
        _require_string(artifact.get("role"), f"artifacts[{index}].role")
        _relative_artifact_path(artifact.get("path"), f"artifacts[{index}].path")
        if "media_type" in artifact:
            _require_string(artifact["media_type"], f"artifacts[{index}].media_type", non_empty=False)
        if "sha256" in artifact:
            sha256 = _require_string(artifact["sha256"], f"artifacts[{index}].sha256")
            if not SHA256.fullmatch(sha256):
                raise ManifestError(f"artifacts[{index}].sha256 must be 64 hex characters")
        if "metadata" in artifact:
            _require_object(artifact["metadata"], f"artifacts[{index}].metadata")


def _validate_unity_overrides(root: dict[str, Any]) -> None:
    if "consumer_overrides" not in root:
        raise ManifestError("Unity consumer requires consumer_overrides.unity")
    overrides = _require_object(root["consumer_overrides"], "consumer_overrides")
    if "unity" not in overrides:
        raise ManifestError("Unity consumer requires consumer_overrides.unity")
    unity = _require_object(overrides["unity"], "consumer_overrides.unity")
    missing = sorted(UNITY_OVERRIDE_KEYS - unity.keys())
    if missing:
        raise ManifestError(
            "consumer_overrides.unity missing required keys: " + ", ".join(missing)
        )
    _assets_path(unity["model_path"], "consumer_overrides.unity.model_path")
    _assets_path(unity["prefab_path"], "consumer_overrides.unity.prefab_path")
    policy = _require_string(unity["material_policy"], "consumer_overrides.unity.material_policy")
    if policy not in {"manifest_or_default", "preserve", "replace"}:
        raise ManifestError(f"invalid consumer_overrides.unity.material_policy: {policy}")
    collider = _require_string(unity["collider"], "consumer_overrides.unity.collider")
    if collider not in {"none", "box", "mesh"}:
        raise ManifestError(f"invalid consumer_overrides.unity.collider: {collider}")
    _assets_path(
        unity["animator_controller_path"],
        "consumer_overrides.unity.animator_controller_path",
        allow_empty=True,
    )


def validate_manifest(payload: Any) -> None:
    root = _require_object(payload, "manifest")
    _reject_unknown_keys(root, TOP_LEVEL_KEYS, "manifest")
    required = {
        "schema_version",
        "asset_id",
        "revision",
        "category",
        "stage",
        "coordinate_system",
        "artifacts",
    }
    missing = sorted(required - root.keys())
    if missing:
        raise ManifestError(f"missing required keys: {', '.join(missing)}")

    if _require_string(root["schema_version"], "schema_version") != SCHEMA_VERSION:
        raise ManifestError(f"unsupported schema_version: {root['schema_version']}")
    asset_id = _require_string(root["asset_id"], "asset_id")
    if not ASSET_ID.fullmatch(asset_id):
        raise ManifestError(f"invalid asset_id: {asset_id}")
    revision = _require_integer(root["revision"], "revision")
    if revision < 1:
        raise ManifestError("revision must be at least 1")
    category = _require_string(root["category"], "category")
    if category not in CATEGORIES:
        raise ManifestError(f"invalid category: {category}")
    stage = _require_string(root["stage"], "stage")
    if stage not in STAGES:
        raise ManifestError(f"invalid stage: {stage}")

    if "source" in root:
        _validate_source(root["source"])
    _validate_coordinate_system(root["coordinate_system"])
    _validate_artifacts(root["artifacts"])

    for key in ("mesh", "materials", "rigging", "qa"):
        if key in root:
            _require_object(root[key], key)
    _validate_unity_overrides(root)


def load_and_validate(path: Path) -> dict[str, Any]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ManifestError(f"cannot read JSON: {exc}") from exc
    validate_manifest(payload)
    return payload


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args(argv)
    try:
        payload = load_and_validate(args.manifest)
    except ManifestError as exc:
        print(f"INVALID: {exc}", file=sys.stderr)
        return 1
    print(f"VALID: {payload['asset_id']} ({payload['schema_version']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
