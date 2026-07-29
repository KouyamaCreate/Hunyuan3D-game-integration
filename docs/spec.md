# Game Integration仕様

## 境界

このrepoは3D生成やBlender後処理を実行しない。Asset Processingが出力したGLB、manifest、QA reportをconsumerとして検証し、Three.js/Unityへimportする。

## Three.js

- GLB、PBR material、skeleton、animationを読み込む
- `consumer_overrides.threejs`からURI、spawn、表示scale、期待QAを取得
- 欠損texture、異常scale、skeleton/animation欠損を検出
- browser E2Eとscreenshotでvertical sliceを検証
- `Signal Run`として、開始、WASD移動、3個の収集目標、60秒タイマー、sentinel危険、スコア、明確な勝敗、再起動を提供する

### Signal Run gameplay contract

- 初期状態は`ready`。Start操作で`playing`へ遷移し、収集数、スコア、残り秒数をUIへ通知する。
- 全signal coreを収集すると`won`（100点×収集数）、sentinel接触または残り時間0で`lost`となる。sentinel接触は同一frameの全収集より優先する。
- `won`/`lost`後のRestart操作はプレイヤー、収集物、スコア、タイマーを初期化して新しい`playing`へ戻す。
- 実Hunyuan GLB、生成GLB、proxyのどれをheroへ差し込んでもゲームルールは同じで、実GLBは外部workspaceから読み込む。

## Unity

- staged modelからPrefab、Material、Collider、Animatorを生成
- `consumer_overrides.unity`からUnity内pathとimport policyを取得
- Editor menuとbatch methodの両方を提供
- PlayMode probeとbuild logをQA結果として収集

## Compatibility

canonical v1を標準とする。旧manifestは各consumer内の明示adapterでv1へ変換し、暗黙に別schemaとして扱わない。

## Cross-consumer integration test

- 兄弟projectのMCP正本 `Hunyuan-mcp-webui/schemas/v1/asset_manifest.schema.json` と `schemas/asset_manifest.schema.json` のJSON内容が一致することを、両repoがある開発環境のroot testで検証する。
- `tests/fixtures/canonical_asset_manifest.json` を同じ入力としてThree.js validatorとUnity静的validatorへ渡し、`asset_id`、schema version、artifact pathの契約をconsumer間で確認する。
- MCP正本の場所は `HUNYUAN3D_MCP_ROOT` 環境変数で上書きできる。

## Three.js LOD import

- `mesh.lods[].node`をGLB内のnode名として解決し、同一assetのLOD0/LOD1/LOD2を1つの`THREE.LOD`へ登録する。
- `mesh.lods[].distance`または`switch_distance`があれば切替距離に使用し、未指定時はlevelごとに10m間隔を使用する。
- `mesh.lods`がない場合は`LOD0`/`LOD1`/`LOD2`のnode名を推測する。manifest指定がGLBと一致しない場合はnode名fallbackを試す。
- mapping不能時は元のGLB sceneを保持し、QAへfallbackと警告を記録する。LOD nodeを`THREE.LOD`外に残さないため、同一GLBの重複描画を防ぐ。
