# Hunyuan3D Game Integration

Hunyuan3Dの処理済みassetを、同じcanonical `asset_manifest`からThree.jsまたはUnityへ取り込む役割プロジェクトです。

## 構成

- `threejs/`: Three.js + Viteの縦切りgame、manifest adapter、Playwright E2E
- `unity/`: Unity 2022.3向けPrefab/Material/Collider/Animator生成、batch build
- `schemas/`: Asset Generationが管理するcanonical schemaのconsumer snapshot
- `scripts/test_all.sh`: engine非依存test、Three.js build、Unity静的test

Three.jsの縦切りは小規模action-adventure「Echoes of the Last Forge」です。公開MCP packのrigged Nyra、Ash Sentinel、Last Forge environment、Forge Heart altar、Ember Sealを読み込み、発光エッジ付きのプレイ床、`SEAL 1..3` waypoint、正立した`GATE · E`、3個のseal収集、戦闘、dodge/stamina、gate解錠、forge点火、timer、勝敗、再起動を持ちます。MCP reference画像をhash検証付きworld backdrop、生成GLBを立体arenaとして使い、manifestの`mesh.lods`を`THREE.LOD`へ渡します。humanoid loaderはhead/foot boneの上下も検査し、反転GLBを表示前に補正します。

## セットアップと検証

```bash
cd Hunyuan3D-game-integration
npm --prefix threejs install
./scripts/test_all.sh
```

実MCP packでブラウザ縦切り:

```bash
cd threejs
npm run build:pack-index -- /absolute/path/to/echoes-last-forge-release-v1
HUNYUAN3D_ASSET_PACK_DIR=/absolute/path/to/echoes-last-forge-release-v1 npm run dev
```

`http://localhost:5173/?pack=/generated-pack/game_index.json`を開きます。外部packはread-onlyで配信され、生成GLB・画像はGitへコピーしません。

Unity Editor testとbatch buildはUnity Licensing Clientが利用できる環境で実行します。静的manifest testはUnityなしで実行できます。

実pack勝利E2E:

```bash
cd threejs
HUNYUAN3D_ASSET_PACK_DIR=/absolute/path/to/echoes-last-forge-release-v1 \
HUNYUAN3D_E2E_SCREENSHOT_DIR=/absolute/path/to/qa \
  npx playwright test tests/real-pack.spec.js
```

実pack E2Eで必須5種類に加えて生成済み環境ランドマーク/propを含む9種類・11 GLB instance、texture reference 22、fallback 0、Nyra 22 bones/7 clips、収集・戦闘・gate・altar・勝利、console/page error 0を確認します。通常俯瞰距離ではLOD2を使います。Unity Editor実importはLicensing Client IPC解消後に再検証します。

## 契約

- schema version: `1.0.0`
- 中間format: GLB/glTF 2.0
- 単位: meter
- engine共通情報はtop-level
- engine固有情報は`consumer_overrides.threejs`または`consumer_overrides.unity`
- manifestのartifact pathは相対path

正本は兄弟project `Hunyuan-mcp-webui/schemas/v1`です。このrepoはconsumer snapshotを保持し、兄弟projectがある開発環境では一致testを実行します。単独cloneではsnapshot自体のconsumer testを実行します。

## License and public assets

このrepositoryの独自code、schema、docs、test fixtureは[MIT License](LICENSE)です。Tencent Hunyuan3D source、model weight、生成画像/GLB、第三者asset、Unity Editorは同梱・再許諾しません。実asset E2EはGit外のworkspaceから読み込みます。依存関係と入力assetの条件は[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)を確認してください。

本projectはTencentおよびUnity Technologiesの公式projectではありません。
