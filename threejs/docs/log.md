# 作業ログ

## 2026-07-29

- マスター計画書 `multi-project-roadmap.md` を全文確認。
- 参照元 `Hunyuan-mcp-webui` の未コミット変更を読み取り専用で確認し、変更対象から除外。
- 独立Gitリポジトリとして Three.js + Vite の縦切りプロジェクトを新規作成。
- 共通 manifest、サンプル GLB ローダー、PBR / skeleton / animation / scale QA、procedural fallback を実装。
- 移動、追従カメラ、簡易衝突、コンソール操作、Playwright E2E とスクリーンショット設定を追加。
- UIのWebGLフォールバック表示とGLB進捗表示を修正し、専用ポートでのE2E実行に固定。
- `npm test` 2件、`npm run build`、`npm run test:e2e` 2件を確認。スクリーンショットを `screenshots/vertical-slice.png` に生成。

## MCP contract v1 migration

- MCP側の `job_request`、`job_result`、`asset_manifest` v1を全文確認。
- 旧Three.js集約manifestをlegacy fixtureへ保存し、MCP v1の単一asset_manifestとゲーム側 `game_index.json` に分離。
- `consumer_overrides.threejs` を実行時のURI、proxy、期待QA、表示高さ、spawnの置き場に変更。
- 正本manifest検証、ゲームindex検証、旧形式アダプタの単体テストを追加。既存縦切りE2Eのアサーションをv1構成へ更新。
- 最終単体テストは5件、ブラウザE2Eは2件成功。MCP側リポジトリへの書き込み・pushは未実施。

## LOD mapping / real 2mv verification

- `mesh.lods`の`LOD0`/`LOD1`/`LOD2`を同一GLBから1つの`THREE.LOD`へ移し、各frameでcamera距離に応じて`LOD.update(camera)`を実行するようにした。
- manifest metadataがない場合のnode-name fallback、mapping不能時の元scene fallback、`duplicateRenderNodes` QAを追加した。
- `scene.js` unit testで3 levels、切替距離、fallback、重複0を確認する。
- `integrated-real-mv-001/processed_textured`の実2mv GLBをPlaywright routeから読み込むbrowser E2Eを実行した。`WebGL ready`、manifest valid、LOD0/1/2 mapping、重複0、page error 0を確認した。Playwrightは3件すべて成功した。

## 2026-07-30 / Signal Run game slice

- 既存のThree.js縦切りを、開始、WASD移動、3個のsignal core収集、60秒タイマー、sentinel接触、score、勝敗、restartを持つ小規模ゲームへ拡張した。
- `evaluateGameOutcome`のunit testを追加し、clear、sentinel優先、時間切れを検証した。Three.js unitは13件成功、Vite production buildも成功した。
- 実2mv PBR GLBは`HUNYUAN3D_REAL_MV_DIR`からPlaywright routeで読み込む。GLBはrepoへコピーせず、既存のmanifest LOD mappingと`duplicateRenderNodes: 0` QAを維持した。
- toolbarと結果overlayの両方のrestart buttonへhandlerを登録し、勝利後に同じmissionを再開できるよう修正した。
- 実2mv PBR GLBを使うPlaywright 4件が成功した。3/3 core、300点、`WON`、勝利screenshot、結果overlayからの再起動を確認した。
