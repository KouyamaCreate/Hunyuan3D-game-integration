# Unity統合仕様

## 目的

MCP の `asset_manifest` v1 を入力に、Unity の取込済みモデル、Prefab、Scene、Animator、Collider を再現する。対象は Phase 7 の最小土台であり、ゲーム本体のルールや大容量アセットは含めない。

## 対応環境

- Unity Editor: `2022.3.44f1` を基準にする
- 対象プラットフォーム: まず macOS Standalone
- 追加の GLB importer パッケージ: 未導入

## MCP asset_manifest v1

Unity側の [Schemas/asset_manifest.schema.json](../Schemas/asset_manifest.schema.json) は、MCP正本 `/schemas/v1/asset_manifest.schema.json` のconsumer snapshotである。正本のsnake_caseと必須項目を維持し、Unity固有値だけを `consumer_overrides.unity` で検証する。

```json
{
  "schema_version": "1.0.0",
  "asset_id": "sample_prop",
  "revision": 1,
  "category": "prop",
  "stage": "processed",
  "source": {
    "prompt": "A small stylized prop",
    "reference_artifact_ids": ["reference_front"],
    "models": [],
    "licenses": []
  },
  "coordinate_system": {
    "unit": "meter",
    "forward": "+Z",
    "up": "+Y"
  },
  "artifacts": [
    {
      "id": "processed_glb",
      "kind": "mesh",
      "role": "processed_mesh",
      "path": "assets/sample_prop/processed/sample_prop.glb",
      "media_type": "model/gltf-binary",
      "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
  ],
  "consumer_overrides": {
    "unity": {
      "model_path": "Assets/Imported/sample_prop/sample_prop.fbx",
      "prefab_path": "Assets/Generated/Prefabs/sample_prop.prefab",
      "material_policy": "manifest_or_default",
      "collider": "mesh",
      "animator_controller_path": ""
    }
  }
}
```

### 正本フィールドとUnity固有フィールド

- `schema_version` は厳密に `1.0.0`。
- `asset_id` は英数字、`.`, `_`, `-` を使用し128文字以内。
- `revision` は1以上の整数。
- `category`、`stage`、`coordinate_system`、`artifacts` はMCP正本のenum・構造に従う。
- `source` は正本どおり任意オブジェクト。`source.glb` は正本の必須項目ではない。
- `artifacts` が工程成果物の正本で、`path` は相対パス、`sha256` はプレフィックスなし64桁hex。
- Unityの `model_path`、`prefab_path`、Material、Collider、Animator設定はトップレベルに置かず、`consumer_overrides.unity` に置く。
- Unity consumerでは `consumer_overrides.unity` とその5項目を必須とする。これはMCP正本への追加制約である。

`job_result` を扱う上位工程では、MCP正本の共通 `artifacts` 配列と `status` enum（`queued` / `running` / `succeeded` / `failed` / `cancelled`）を使う。Unity import pipelineは現在 `asset_manifest` の `stage` と artifacts を入力にする。

## パス規約

- `artifacts[].path` は `Hunyuan3D-workspace` 等からの相対パス。絶対パスと `..` を禁止する。
- `consumer_overrides.unity.model_path`、`prefab_path`、`animator_controller_path` はUnityプロジェクト内の `Assets/` 相対パス。
- GLBは交換形式の正本として `artifacts` に記録し、Unityの標準経路は変換済みFBX等を `Assets/Imported/` にステージする。
- GLB、変換済みモデル、テクスチャ、Prefab、MaterialはGit管理しない。

## 自動importとPrefab

1. WorkerがGLB等を成果物として出力し、MCPの `artifacts` に記録する。
2. 変換工程がUnity対応モデルをプロジェクトの `Assets/Imported/<asset_id>/` にステージする。
3. v1 manifestを `Assets/Import/Manifests/` に置く。
4. `Hunyuan3DAssetPostprocessor` がmanifest更新を検知し、遅延実行で `Hunyuan3DImportPipeline` を起動する。
5. Pipelineは `consumer_overrides.unity` を検証し、モデルがなければ待機警告を出す。揃えば次を行う。
   - Material slotを確認し、欠損時は `Assets/Generated/Materials/` に既定Materialを作る
   - `collider` が `mesh` / `box` の場合にColliderを付与する
   - Controllerのパスが存在する場合にAnimator Controllerを割り当てる
   - 指定されたPrefabパスへPrefabを再生成する

## 旧v0からの移行

旧形式（`schema_version=1.0`、`source.glb`、トップレベル `unity`）は直ちに捨てず、互換スナップショットと変換ツールを残す。

```sh
python3 Tools/manifest_compat.py old_manifest.json \
  --output Assets/Import/Manifests/migrated_manifest.json
python3 Tools/validate_manifest.py Assets/Import/Manifests/migrated_manifest.json
```

変換後は、旧 `source.glb` を `artifacts[]` の `processed_mesh` へ、旧トップレベル `unity` を `consumer_overrides.unity` へ移す。

## Collider / Animator

- `mesh`: `MeshFilter.sharedMesh` に対応するMeshColliderを作る。SkinnedMeshRendererの完全な動的Colliderは未実装。
- `box`: ルートにBoxColliderを作る。
- `none`: Colliderを追加しない。
- Controllerのパスが空ならAnimatorを自動生成しない。
- Controllerが存在すればAnimatorを追加または再利用して割り当てる。

## Scene / PlayMode / batch build

- `Assets/Scenes/Bootstrap.unity` を最小検証Sceneとする。
- `Hunyuan3DPlayModeProbe` はSceneロード時に検証ログを出す。
- `Hunyuan3DProjectValidator` はv1 manifest、Build Settings、パス規約、変換済みモデルの存在を検査する。
- `Hunyuan3DBatchBuild.Perform` はValidatorエラー時にビルドせず、`Artifacts/validation_report.json` を出す。

## 未実装

- Unity内でのGLB直接import
- PBR全マップと色空間の自動設定
- 任意形状の最適Collider / LOD自動生成
- Animator Controllerの自動生成と人型リターゲット
- 実アセットを配置したPlayMode / build実行
