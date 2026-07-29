# Hunyuan3D Game Unity

Hunyuan3D の成果物を Unity のゲーム統合へ受け渡すための独立プロジェクトです。

現時点では、Unity 2022.3 LTS を基準に、次の境界を用意しています。

- GLB を正本アセットとして保持し、Unity 取込用の変換済みモデルを別パスへステージする
- 共通 `asset_manifest.json` から Prefab、Material、Collider、Animator の設定を再現する
- Scene の PlayMode 検証とバッチビルドの入口を Unity Editor スクリプトで提供する
- 大容量モデル、テクスチャ、Unity のキャッシュ・ビルド成果物は Git 管理しない

## 先に読むファイル

- [docs/README.md](docs/README.md): ドキュメントの入口
- [docs/spec.md](docs/spec.md): 現在の取込・生成仕様
- [docs/log.md](docs/log.md): 作業履歴
- [docs/notes.md](docs/notes.md): 未決定事項と調査メモ
- [Schemas/asset_manifest.schema.json](Schemas/asset_manifest.schema.json): MCP asset_manifest v1 のUnity consumer snapshot
- [Tools/manifest_compat.py](Tools/manifest_compat.py): 旧v0 manifestの移行アダプタ

## Unity セットアップ

1. Unity Hub で Unity `2022.3.44f1` を追加済みのプロジェクトとして開く。
2. 生成物ワークスペースのルートを `HUNYUAN3D_WORKSPACE_ROOT` 環境変数で設定する。絶対パスをマニフェストへ書かない。
3. 変換済みモデルを `Assets/Imported/<asset_id>/` にステージする。
4. `Assets/Import/Manifests/` に `asset_manifest.json` を配置する。
5. Unity Editor の `Hunyuan3D > Rebuild Prefabs From Manifests` を実行する。

GLB の直接読込パッケージは追加していません。現段階の標準経路は、Blender Processor 等が GLB から Unity 対応形式へ変換し、Unity が変換済みモデルを import する方式です。直接 GLB import が必要になった場合は、別途パッケージ採用を決めてから `Packages/manifest.json` を変更します。

## 静的テスト

Unity Editor のライセンス接続が利用できる環境では、次を実行します。

```sh
python3 -m unittest discover -s Tests -v
```

Unity 側は次のメニューまたはバッチ入口を使用します。

```sh
Unity -batchmode -quit -projectPath . \
  -executeMethod Hunyuan3D.Hunyuan3DBatchBuild.Perform \
  -hunyuanBuildPath Artifacts/Build/Hunyuan3DGame.app
```

GitHub への公開・push はこのプロジェクトの初期作業では行いません。
