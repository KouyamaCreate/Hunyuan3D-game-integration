# 作業ログ

## 2026-07-29

### 変更

- Unity 2022.3.44f1 を基準にした独立プロジェクトの最小構成を作成した。
- 共通 `asset_manifest.json` の Unity 側互換スキーマ、パス検証、manifest-driven import の入口を追加した。
- Prefab、Material、Collider、Animator の再生成方針を Editor スクリプトとして定義した。
- 最小 Scene、PlayMode probe、Project Validator、batch build の入口を追加した。
- Python 標準ライブラリだけで実行できるマニフェスト検証テストを追加した。
- Unity 2022.3 Managed API を参照した静的コンパイルを実行し、`ModelImporter.importMaterials` の削除済みAPIを除去した。
- テスト計画と、Unity Licensing Client 接続待ちの検証項目を記録した。

### 理由

- Phase 7 の実装に入る前に、MCP / Worker / Blender Processor との受け渡し境界を独立リポジトリ内で固定するため。
- 追加 Unity パッケージが未承認・未導入のため、GLB の直接 import ではなく変換済みモデルを標準経路とした。

### 影響

- Unity の生成キャッシュ、モデル、テクスチャ、Prefab、Material、ビルドは Git 管理外になる。
- マニフェスト更新時に Editor が再生成処理を起動できる。
- JSONテスト4件とUnity API静的コンパイルが成功している。

### 残り

- MCP側の正本JSON Schema v1とのconsumer snapshot差分を確認済み。今後の正本変更時もこのsnapshotを追随させる。
- GLB → Unity 対応形式の変換 Worker の実際の出力パスを確定する。
- Unity ライセンス接続可能な環境で Editor compile、PlayMode、batch build を実行する。

## 2026-07-29 (MCP contract v1 migration)

### 変更

- MCP正本 `asset_manifest.schema.json` v1に合わせ、`schema_version=1.0.0`、`revision`、`category`、`stage`、`source`、`coordinate_system`、共通 `artifacts` 配列をconsumer snapshotへ反映した。
- Unity固有の `model_path`、`prefab_path`、Material、Collider、Animator設定を `consumer_overrides.unity` へ移した。
- Artifactのパスを相対パスに限定し、sha256をプレフィックスなし64桁hexへ変更した。
- 旧v0 schemaを保存し、旧形式からv1へ変換する `Tools/manifest_compat.py` と互換テストを追加した。

### 理由

- MCPを契約の正本とし、Unity consumer固有の必須値が工程間契約へ混入しないようにするため。
- 既存のv0 manifestを破棄せず、明示的な移行経路を残すため。

### 影響

- Unity Editor import pipelineはトップレベル `unity` ではなく `consumer_overrides.unity` を読む。
- 新しいmanifestはMCP v1形式で作成する。
- 旧形式は互換アダプタを通してから `Assets/Import/Manifests/` に配置する。

### 残り

- MCPの `job_request` / `job_result` をUnity batch実行と接続し、`status` と共通 `artifacts` を実行結果へ出す。

## 2026-07-29 (cross-consumer integration verification)

### 変更

- Three.jsとUnityが同じ `tests/fixtures/canonical_asset_manifest.json` を受け取るroot integration testを追加した。
- MCP正本schemaとGame Integration側snapshotのJSON一致testを追加した。

### 確認

- `./scripts/test_all.sh` 成功: root共有fixture 2件、Unity静的test 8件、Three.js test 5件、Vite build。
- Unity Editorはlicense IPC blockerによりT3/T4を実行できない。`LicenseClient-koseiyamamoto` channel不存在後、60秒timeout、exit code 199を確認した。
