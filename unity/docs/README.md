# ドキュメント入口

このプロジェクトの仕様と作業状態は次の順で確認します。

1. `spec.md`: 現在実装している Unity 取込・Prefab・Scene・検証・ビルドの仕様
2. `log.md`: 変更履歴と確認結果
3. `notes.md`: 未決定事項、外部プロジェクトとの境界、確認待ち
4. `test-plan.md`: テストレベル、実行方法、未実行理由

共通の工程契約は、参照元 MCP プロジェクトの `schemas/v1/asset_manifest.schema.json` と `docs/multi-project-roadmap.md` を基準にします。このプロジェクト内の `Schemas/asset_manifest.schema.json` はUnity consumer snapshotで、MCP側の正本を置き換えません。旧形式は `Schemas/asset_manifest.legacy-v0.schema.json` と `Tools/manifest_compat.py` に残します。
