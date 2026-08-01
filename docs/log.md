# 作業ログ

## 2026-08-01 / navigation、waypoint、humanoid orientation hardening

- 公式real packのgate assetをlogical gate position `[3.7, 0, -2.7]`へ揃えた。
- `scene.walkable_regions`を追加し、可視プレイ床の外へplayer/enemyが移動できない契約にした。
- sealの地面リングとラベル、gateの正立ガイド、HUDの次目的表示を追加し、sealを集める意味とE操作地点を明示した。
- Three.js loaderにhead/foot boneの上下検査を追加し、反転humanoidをroot一回転で補正してgroundingするようにした。
- 実MCP pack E2Eで9 asset、gate位置、3 walkable region、HUD route、床端での移動制限、勝利経路を検証する。

## 2026-07-29

- Three.jsとUnityの独立repoを役割単位のGame Integrationへ統合
- 元repoは削除せず移行元として保持
- canonical asset manifest snapshotを追加
- 役割横断のtest runnerを追加

### Cross-consumer contract verification

- MCP正本schemaとroot snapshotのJSON一致testを追加した。
- 同一の `tests/fixtures/canonical_asset_manifest.json` をThree.js validatorとUnity静的validatorへ渡すroot integration testを追加した。
- Unity Editorのlicense IPCが利用できない場合に備え、Unityなしの静的validatorを継続して実行する。
- Unity 2022.3.44f1を一時コピーへ起動したが、`LicenseClient-koseiyamamoto` IPC channelが存在せず、Licensing Client待機60秒後にexit code 199で終了した。T3/T4は未実行のまま静的testを完了扱いとする。
- 正式repoで `./scripts/test_all.sh` を再実行し、root共有fixture 2件、Unity静的test 8件、Three.js test 5件、Vite build成功を確認した。
- Codex sandboxでの通常dist出力は`EPERM`（`dist/assets/.gitkeep`削除不可）だったが、正式repoのrunnerではbuild blockerにならなかった。

### Real Hunyuan PBR browser E2E

- Codex Image Gen→Hunyuan3D-2.1 Shape→Paint-2.1→Blender Headlessで生成した44MBの実GLBをPlaywright routeからThree.jsへ投入した。
- WebGL renderer、canonical manifest、GLTFLoader、PBR/texture QAを縦断した。
- 結果は`WebGL ready`、manifest valid、asset pass、texture 2、QA healthy、error 0。
- screenshotはGit管理外のArtifact Workspace `integrated-real-001/threejs-real-e2e.png`へ保存した。

### Real Hunyuan 2mv browser E2E

- Codex Image Gen 4方向→Hunyuan3D-2mv→Paint-2.1→Blender Headlessの42MB実GLBをThree.jsへ投入した。
- `hero` ID固定だったruntime asset選択を、loadableな`hero`優先・それ以外は最初のloadable GLBへfallbackする実装へ変更した。
- 実asset ID `integrated-real-toolbox-mv`のまま、WebGL ready、manifest valid、asset pass、texture 2、QA healthy、error 0を確認した。
- screenshotはArtifact Workspace `integrated-real-mv-001/threejs-real-e2e.png`へ保存した。
- Three.js unit 7件とVite production buildが成功した。

### Three.js LOD mapping

- 同一GLB内の`LOD0`/`LOD1`/`LOD2`を`mesh.lods`のnode名で解決し、1つの`THREE.LOD`へ移した。
- metadata欠落・不一致時のnode-name fallback、mapping不能時の元scene fallback、`duplicateRenderNodes` QAを追加した。
- Three.js unit test 10件、Vite production build、Playwright browser E2E 3件が成功した。実2mv GLBでは3 level mapping、重複0、page error 0を確認した。

### Signal Run gameplay slice

- Three.js縦切りを、開始/勝敗/再起動、WASD移動、3個のsignal core、60秒タイマー、sentinel危険、score、明確なclear条件を持つ`Signal Run`へ更新した。
- 実2mv GLBのheadless描画速度に依存しないよう、勝利E2Eは固定時間移動ではなく3個回収完了をpollする。
- toolbarと結果overlayの両方にあるrestart buttonへhandlerを登録し、勝利後の再起動を修正した。
- `GAME_RULES` / `evaluateGameOutcome`のunit testを追加し、Three.js unit 13件とVite production build成功を確認した。
- 実2mv PBR GLB、manifest、LOD0/1/2の経路は既存のまま外部workspaceから利用する。生成GLB、node_modules、screenshotsはGit管理対象にしない。
- 実2mv PBR GLBを使うPlaywright 4件が成功した。Signal Runは3/3回収、300点、`WON`、勝利screenshot、結果overlayからの再起動を確認した。
