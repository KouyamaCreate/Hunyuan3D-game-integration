# 調査メモ・未決定事項

## 確認済み

- Unity Hub 3.19.5 がインストール済み。
- Unity Editor `2022.3.44f1`、`6000.2.5f1`、`6000.3.6f1` が存在する。
- `2022.3.44f1` の Editor バイナリは起動情報を返したが、sandbox からは Unity Licensing Client の IPC に接続できず、空のテンプレート生成は完了しなかった。
- 参照元 `Hunyuan-mcp-webui` は未コミット変更があるため、読み取りのみ行った。

## 今回採用した判断

- 2022.3 LTS をプロジェクト基準にした。Unity 6 固有機能を前提にしない。
- GLB 直接 import のためのパッケージは追加しない。GLB は交換形式、Unity では変換済みモデルを import する。
- 自動生成 Prefab / Material は `Assets/Generated/` に置くが、生成物として Git 管理しない。
- MCP asset_manifest v1 の正本フィールドを維持し、Unity固有値だけを `consumer_overrides.unity` に置く。
- 旧v0形式は直ちに削除せず、legacy schemaと `Tools/manifest_compat.py` で移行可能にする。

## 次に確認すること

- MCP 正本スキーマの将来変更時は、`Schemas/asset_manifest.schema.json` のconsumer制約だけを追随させる。
- v1の `job_request` / `job_result` をUnity batch入口へ直接接続する工程は未実装。
- Blender Processor が出力する変換済みモデルの拡張子と軸変換結果を確定する。
- GLB 直接 import が必要な場合、採用パッケージ、ライセンス、Unity 2022.3 対応版を承認後に追加する。
- 実機でメッシュ Collider のポリゴン数上限と Animator Controller のリターゲット条件を検証する。
