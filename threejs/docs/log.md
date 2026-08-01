## 2026-08-01 navigation、waypoint、humanoid orientation hardening

### 変更

- official real packのgate配置をlogical interaction位置へ揃えた。
- `walkable_regions`を追加し、プレイ床の外へのplayer/enemy移動を止める可視プレイ台を実装した。
- sealの地面マーカー・ラベル、正立gate guide、HUD route markerを追加した。
- Three.js loaderにhead/foot bone検査と反転humanoidの一度だけのroot補正を追加した。
- rigged artifactへ切り替えたcharacterにstatic processed artifactのLOD metadataを誤適用しないようにした。
- real-pack E2Eへgate座標、walkable region、route marker、床端の移動制限を追加した。

### 検証

- 実MCP packのNyraでY-up、grounded、22 bones、7 clips、スキニング変形を確認した。
- `npm test`、Vite build、real-pack Playwright E2Eを再実行する。

## 2026-08-01 runtime helper可視化修正

### 変更

- Blender環境GLBのoccluder、collider、navmesh hint nodeをThree.js renderから除外した。
- helper名判定のunit testと、playing状態の実pack screenshotを追加した。

### 理由

- 不可視runtime proxyの巨大な面が生成背景とキャラクターを覆っていたため。
## 2026-08-01 公式real pack browser E2E

### 変更

- 外部pack mountから実5アセットを同時ロードし、rigged hero URI、7 clip以上、texture、fallbackなし、移動、収集、戦闘、gate、forge victoryを検証するPlaywright specを追加した。

### 理由

- 単一GLBを5役へ模擬配置するfixtureではなく、公式MCPが生成した各アセットを実ゲームで使うことを証明するため。
## 2026-08-01 実MCP pack consumer index

### 変更

- 公式handoff manifestからread-only配信用`game_index.json`を生成するconsumer scriptを追加した。
- humanoidは静的processed GLBではなく`rigged_artifact_id`のGLBを優先するようにした。
- game index側Three.js overrideをmanifest overrideへマージし、表示高とQA契約を実packごとに指定可能にした。

### 理由

- 実MCP pack全体をゲームへ接続し、Nyraのskeletonと7 animationを実際にruntime利用するため。

# 作業ログ

## 2026-07-29 / manifest v1 and LOD

- ゲーム側をMCP v1の単一asset manifest + ゲーム固有game indexのconsumerへ整理した。
- `consumer_overrides.threejs`をURI、spawn、表示高さ、期待QAの置き場とした。
- `mesh.lods`のLOD0/1/2を1つの`THREE.LOD`へmappingし、metadata欠落時のnode-name fallback、mapping不能時のoriginal-scene fallback、重複描画QAを追加した。
- 大容量GLBはrepoへコピーせず、workspaceからE2E routeで検証する方針を固定した。

## 2026-07-30 / Echoes of the Last Forge

- workspaceのworld spec、key art、asset directionに合わせて第三者視点のforge exploration/action sliceへ再設計した。
- visible release assetを`nyra-forge-warden`、`ash-sentinel`、`last-forge-chamber`、`forge-heart-altar`、`ember-seal`へ集約した。
- Nyraのhumanoid animation contract（idle/walk/run/attack/dodge/hit/death）と、Sentinelのnon-humanoid `creature` pathをloaderで分離した。Sentinelはrigなしでもwhole-body procedural motion/AI対象になる。
- 3 seal収集、sprint/stamina、dodge、enemy pursuit/contact damage/attack、gate unlock、forge heart ignition、win/lose/restart、HUDを実装した。
- release provenanceがMCPでない場合はStartをロックし、自動primitive代替を行わない。primitiveは明示的debug fallbackと不可視collision/nav/debug dataに限定した。
- `?pack=/served/path/game_index.json`でMCP handoff indexを差し替えられるようにした。

## 検証

- `npm test`: 13件成功。
- `npm run build`: 通常権限で成功。chunk size warningのみ。
- Playwright: MCP pack required gate、5 asset load、creature enemy、LOD、page errorなし、play-to-win、play-to-lose、restartを検証するテストへ更新。
- E2Eではworkspaceのprocessed GLBをrouteするだけで、repoへのコピー・public再配布は行わない。

## 権利と配布

- model weights、生成GLB、texture、探索画像はpublic repoに追加しない。
- 各MCP/Blender handoff manifestのprovenance・license情報を生成物の出所とし、ゲームrepo側で権利を再保証しない。

## 2026-07-30 / external MCP pack serving and manifest URL resolution

- normalizeAssetManifest のGLB artifact URIをサイトルート基準から manifestUrl 基準へ変更した。processed_asset.glb は per-asset asset_manifest.json と同じディレクトリから解決される。
- artifact/index manifest pathの相対・traversal-free検証を共通化し、絶対path、URI scheme、backslash、encoded traversalも拒否する。
- vite.config.js に HUNYUAN3D_ASSET_PACK_DIR -> read-only /generated-pack/ mountを追加した。dev serverとpreview serverでgame index、per-asset manifest、GLBを同じ外部rootから配信する。
- 一時fixtureを使って3段配信、HEAD、read-only、traversal/absolute path拒否を検証し、実MCP asset packやGLBはコピーしていない。
- npm test: 19件成功。
- npm run build: 成功。Viteの既存chunk size warningのみ。
## 2026-08-01 実environment配置とrigged character browser QA

- 広景から生成されたLast Forge environment set-pieceを中央から遠景側へ移し、表示高を5.6mへ調整した。
- cameraを近接三人称からarena俯瞰の減衰追従へ変更し、生成環境内へのcamera侵入を防いだ。
- 実pack E2EへNyraのcanonical寸法、22 bones、7 clips、required animation完全性を追加した。
- public MCP stateのenvironment reference imageをSHA-256検証し、`scene.backdrop`としてconsumer indexへ追加した。
- environment GLBをcompact arenaの立体台へ再配置し、hero/enemy/altar/sealのspawnを同じ範囲へ集約した。
- browser E2Eでbackdrop load、MCP stdio provenance、relative pack URIを検証するようにした。
- gateとaltarのinteraction範囲が重なる場合、固定gate優先ではなくplayerに近い方を選ぶようにした。
- manifestにswitch distanceがない場合のLOD間隔を10mから6mへ調整し、俯瞰cameraでは12m以遠のLOD2を使ってtriangle負荷を抑えるようにした。
