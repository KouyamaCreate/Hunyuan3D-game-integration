# Hunyuan3D Game / Three.js

Hunyuan3D の成果物を共通 manifest 経由で Three.js に取り込み、縦切りシーンで軽量に検証する独立プロジェクトです。

## 現在の到達点

- Three.js + Vite のブラウザ実行基盤
- MCPの単一アセット契約v1（`asset_manifest`）を各アセット単位で消費
- 複数アセットのゲーム配置は `public/manifest/game_index.json` に分離
- Three.js固有値（URI、proxy、期待QA、表示高さ、spawn）は `consumer_overrides.threejs` に限定
- サンプル GLB（Three.js の RobotExpressive）をロードし、PBR / skeleton / animation / scale を検査
- GLB が取得できない場合も procedural proxy でシーンを起動するフォールバック
- 1キャラクター、1敵、4小物、1部屋、移動、カメラ追従、簡易衝突、コンソール操作
- 小規模ゲーム「Signal Run」: 開始、3個のsignal core収集、60秒タイマー、sentinel危険、スコア、勝敗、再起動
- 欠損テクスチャ、異常スケール、skeleton / animation 欠損を検出するQA結果表示
- `mesh.lods`のLOD0/LOD1/LOD2を1つの`THREE.LOD`へmappingし、重複描画をQAで検出
- Playwright のブラウザE2Eと自動スクリーンショット

## セットアップ

```bash
npm install
npm run dev
```

ブラウザで `http://localhost:5173` を開きます。`Start mission`で開始し、`WASD`で移動して3個のsignal coreを集めます。60秒以内に全て集めれば勝利、sentinelに接触するか時間切れで敗北です。終了後は`Run it again`または右上の再起動ボタンでリスタートできます。`E`または右ペインの`Trigger console probe`では既存のコンソール統合も確認できます。

## テスト

```bash
npm test
npm run build
npm run test:e2e
```

実2mv GLBのLODとゲーム勝利 browser E2Eは、`HUNYUAN3D_REAL_MV_DIR`（既定値: `Hunyuan3D-workspace/jobs/integrated-real-mv-001/processed_textured`）からmanifestとGLBを読み込みます。fixtureはPlaywright routeから渡し、repoへコピーしません。fixtureがない環境ではこのcaseだけskipされます。

Playwright のスクリーンショットは `screenshots/` に生成されます。モデルウェイトや生成GLBなどの大容量成果物はGit管理しません。ローカルの成果物を使う場合は、MCP正本の `artifacts[].path` と、Three.js実行用の `consumer_overrides.threejs.uri` を差し替えます。

## 受け渡し契約

MCP v1の単一 `asset_manifest` は `schema_version: "1.0.0"`、`asset_id`、`revision`、`category`、`stage`、`coordinate_system`、共通 `artifacts[]` を持ちます。ゲーム側の複数アセット一覧は `game_index.json` が持ち、Three.js固有の値は `consumer_overrides.threejs` に置きます。旧集約形式は `src/manifest.js` の互換アダプタで読み取り可能です。
