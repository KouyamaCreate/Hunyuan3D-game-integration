# Manifest staging

ここには MCP `asset_manifest` v1（`schema_version=1.0.0`）を配置します。

- `artifacts[].path` は `Hunyuan3D-workspace` からの相対パス
- `consumer_overrides.unity.model_path` は `Assets/Imported/` 以下の変換済みモデル
- `consumer_overrides.unity.prefab_path` は `Assets/Generated/Prefabs/` 以下
- `consumer_overrides.unity.animator_controller_path` は空文字または `Assets/` 相対パス

GLB や変換済みモデルそのものは Git に追加しません。
