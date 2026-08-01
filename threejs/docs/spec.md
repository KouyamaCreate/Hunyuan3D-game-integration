# Three.js Game Integration仕様 / Echoes of the Last Forge

## 目的と境界

このrepoはHunyuan3Dの生成・Texture生成・Blender処理を実行しない。公開MCP toolが出力したasset pack、単一asset manifest、handoff QAをconsumerとして検証し、Three.jsへimportしてゲーム化する。

可視release geometryの正規入口はMCP stdio JSON-RPCのpublic `tools/call`結果だけである。`game_index.json` が `release_ready: true`、`producer.interface: "mcp"`、`producer.system: "Hunyuan-mcp-webui"`、`producer.tool_call_id`を満たさない場合、ゲームはStartを無効化する。直接worker実行、探索用画像、ローカルGLBの手コピーはrelease入力にしない。primitiveは `?debugFallback=1` を明示した診断時の可視fallback、または不可視collision/nav/debug dataだけに限定する。
`scripts/build-game-index.mjs`は正式handoff manifestをconsumer indexへ変換する。official real MCP stdio provenance、必須5アセット、ready status、manifest identity/stage、mesh実体を検証し、characterは`rigging.rigged_artifact_id`を表示meshとして優先する。game indexの`consumer_overrides.threejs`はasset manifest側overrideへ上書きマージされ、表示高とQA期待値をゲーム単位で指定できる。
GLB内の`H3D_OCCLUDER`、`H3D_COLLIDER`、`H3D_NAVMESH_HINT`とその子nodeはcollision/nav/occlusion metadataとして保持するが、Three.js renderでは`visible=false`にする。runtime helper proxyを背景geometryとして表示してはならない。



## World: Echoes of the Last Forge

workspaceの `echoes-last-forge` world spec、`concepts/world-key-art.png`、`concepts/asset-direction.md` を基準とする。charcoal iron、weathered stone、oxidized bronze、ember orange、cyan spirit lightの世界観で、第三者視点の短い探索アクションにする。

正規asset packは次の5 assetを含む。

| asset | role | category | runtime contract |
| --- | --- | --- | --- |
| `nyra-forge-warden` | player | `character` | humanoid skeleton、idle/walk/run/attack/dodge/hit/death |
| `ash-sentinel` | enemy | `creature` | non-humanoid、rig/clip不要、whole-body procedural motion + AI |
| `last-forge-chamber` | environment | `environment` | 生成された可視landmark、LOD、collider、occluder/navmesh hints |
| `forge-heart-altar` | objective | `prop` | forge heart、emissive metadata、collider、LOD |
| `ember-seal` | collectible | `prop` | 1生成assetを3 instance利用、emissive metadata、collider、LOD |

`creature`はhumanoid `character`とloaderで分岐する。enemyはrigがなくてもGLBを可視表示し、AI pursuit、contact damage、defeat、whole-body bob/turn motionの対象になる。Nyraだけはmanifestのrequired animation contractをQAへ反映する。

## Gameplay contract

- `ready`からStartで`playing`へ遷移する。
- `WASD` / 矢印で探索、`Shift`でsprint、`Ctrl`でquiet movement、`Q`/`X`でdodge、`Space`でattack、`E`でgate/altar interact。
- 3個の`ember-seal`を集めるとforge gateがawakenedになる。
- Ash Sentinelは視認範囲で追跡し、接触でHPを削る。攻撃2回でcoreを破壊できる。dodge中は無敵時間を持つ。
- staminaはsprintで減り、非action時に回復する。HPが0になるか360秒を使い切ると`lost`。
- 3 sealとSentinel defeat後にgate近傍でEを押すと`gateUnlocked`、forge-heart-altar近傍でEを押すと`won`。
- `won`/`lost`後のRestartはplayer、seal instance、敵、gate、altar、HP、stamina、score、timerを初期化して`playing`へ戻す。
- HUDにはphase、objective、score、timer、seal count、HP、stamina、Sentinel mode/HP、gate、heart、QA、draw calls、triangles、loaded clipsを表示する。

## Navigation / orientation

- `scene.spawn_points.gate`とgate asset placementは同一座標で、表示されたゲートと`E`のinteraction volumeを一致させる。
- `scene.walkable_regions`が指定されたpackでは、その矩形の外へのplayer/enemy移動を拒否し、同じ領域を可視の発光エッジ付きプレイ床として描画する。
- sealには`SEAL 1..3` waypoint、gateには正立した`GATE · E` waypointを表示する。HUD route markerはseal、Sentinel、gate、forge heartの順に現在目的を示す。
- canonical座標はmeter / forward `-Z` / up `+Y`。humanoid loaderはhead/foot boneの上下関係を検査し、反転GLBだけを一度補正してからgroundingする。結果はasset QAの`orientation`へ記録する。

## Runtime import

1. Load game_index.json; the URL query ?pack=/served/path/game_index.json selects another served index.
2. Load one asset_manifest v1 per index entry and normalize consumer_overrides.threejs into runtime assets.
3. Validate artifacts[].path as relative and traversal-free, then resolve the GLB URI against manifestUrl, the URL of that per-asset manifest. It is not resolved against the site root.
4. When HUNYUAN3D_ASSET_PACK_DIR is set, the Vite dev/preview server mounts that external directory read-only at /generated-pack/. The game index, per-asset manifests, and GLBs are served from the same pack root.
5. Enable Start only after MCP release provenance and all required asset GLBs have loaded.
6. A release asset without a visible GLB is an error; it is not replaced with an automatic primitive.

### LOD / collision / performance

- `mesh.lods`の`LOD0`/`LOD1`/`LOD2`を1つの`THREE.LOD`へmappingする。metadataがない場合はnode名推定、mapping不能時はoriginal scene保持とQA warning。
- manifestがstatic `processed_asset`のLOD情報を持ちながら実際の表示artifactが`rigged_asset`の場合、そのLOD情報をruntimeへ持ち込まない。artifactのnodeと一致するLODだけをQA対象にする。
- `consumer_overrides.colliders`、manifest colliders、scene collidersは不可視collision dataとして使う。environment GLBの可視meshをcollision代わりに複製しない。
- renderer pixel ratioは最大1.5、shadow mapは1024、runtime inspectorでdraw calls/triangles/FPSを観測する。目標はこのMacで30 FPS以上。

## Verification

- unit: gameplay state、互換export、manifest v1、`creature` category、LOD mapping。
- build: Vite production build。
- Playwright: MCP pack required gate、5 asset load、creature path、LOD、page errors、play-to-win、play-to-lose、restart。
- E2E fixtureのGLBはworkspaceからrouteするだけで、repoへコピー・再配布しない。

## 非目標

- 任意の人型をゲーム側だけで自動rigすること
- MCP/Blenderの生成処理をこのrepoへ重複実装すること
- 生成assetの権利をゲームrepoが保証すること
- バイナリアセットやmodel weightsをpublic repoへ追加すること

## External MCP pack development server

Run HUNYUAN3D_ASSET_PACK_DIR=/absolute/path/to/pack npm run dev to enable the hunyuan3d-external-asset-pack Vite plugin. It exposes the pack root under /generated-pack/ and allows only GET/HEAD. After URL decoding, .., ., absolute paths, URI schemes, and backslashes are rejected. Symlink targets are checked with realpath and must remain inside the pack root. No write operation or root-outside file exposure is performed.

The query URL ?pack=/generated-pack/game_index.json resolves index -> per-asset manifest -> artifact GLB consistently. The generated pack does not need to be copied into this repository.
実MCP packのenvironment GLBは`game_index.consumer_overrides.threejs.placement`でcompact arenaの立体プレイ台として配置する。同じpublic MCP Image stageが生成したenvironment reference imageをhash検証付き`scene.backdrop`として読み込み、3D set-pieceの背後にworld contextを表示する。backdropの不存在・hash不一致・browser load失敗はrelease packを開始可能にしない。カメラはarena全体とplayer/enemy/objectiveを同時に読める減衰追従付き俯瞰とし、生成environmentの内側へ侵入しない。rigged characterのbrowser QAはcanonical Y-upでheight 1.7〜1.9m、width 1.3m未満、depth 0.6m未満、22 bones以上、7 clips、required clip欠落なしをrelease条件とする。
