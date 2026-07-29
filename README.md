# Hunyuan3D Game Integration

Hunyuan3Dの処理済みassetを、同じcanonical `asset_manifest`からThree.jsまたはUnityへ取り込む役割プロジェクトです。

## 構成

- `threejs/`: Three.js + Viteの縦切りgame、manifest adapter、Playwright E2E
- `unity/`: Unity 2022.3向けPrefab/Material/Collider/Animator生成、batch build
- `schemas/`: Asset Generationが管理するcanonical schemaのconsumer snapshot
- `scripts/test_all.sh`: engine非依存test、Three.js build、Unity静的test

Three.jsの縦切りは小規模ゲーム「Signal Run」として、開始、WASD移動、3個のsignal core収集、60秒タイマー、sentinel危険、スコア、勝敗、再起動を持つ。画面上のheroには実Hunyuan 2mv PBR GLBを外部fixtureとして差し込み、manifestの`mesh.lods`を1つの`THREE.LOD`へ渡す。

## セットアップと検証

```bash
cd Hunyuan3D-game-integration
npm --prefix threejs install
./scripts/test_all.sh
```

ブラウザ縦切り:

```bash
npm --prefix threejs run dev
```

Unity Editor testとbatch buildはUnity Licensing Clientが利用できる環境で実行します。静的manifest testはUnityなしで実行できます。

実2mv勝利E2E:

```bash
HUNYUAN3D_REAL_MV_DIR=/path/to/processed_textured \
  npm --prefix threejs run test:e2e
```

単一画像2.1と4方向2mvの実Hunyuan3Dアセットについて、PBR texture 2枚を含むBlender処理後GLBをThree.js WebGLへ読み込み、manifest valid / asset pass / QA healthyを確認済みです。Three.jsは`hero`を優先し、存在しない場合は最初のloadable GLBを描画対象にします。同一GLB内の`mesh.lods`（LOD0/1/2）は1つの`THREE.LOD`へmappingし、QAで重複描画0を確認します。実2mvを使うゲーム勝利E2Eは、外部fixtureをrouteするためGLBをrepoへコピーしません。Unity Editor実importはLicensing Client IPC解消後に再検証します。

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
