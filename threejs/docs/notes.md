# 保留事項と運用メモ

- checked-in `public/manifest/game_index.json` は意図的に `release_ready: false` の未設定状態。MCP公開toolのhandoff indexで置き換えるまでStartは無効。
- MCP packはweb serverから配信し、絶対filesystem pathをブラウザへ渡さない。必要なら `/?pack=/served/path/game_index.json` を使う。
- `category: "creature"` は非人型enemy専用。rig/animationがなくてもゲーム側でwhole-body procedural motionとAIを適用する。humanoid `character`だけanimation contractを必須判定する。
- `last-forge-chamber`のvisible geometryはMCP生成assetが正規。collider、occluder、navmesh hintsは不可視データとして消費する。
- `ember-seal`は1生成assetを3箇所へinstance配置する。見た目の一貫性と生成コストを両立する。
- `?debugFallback=1` は診断専用で、release E2Eや実ゲームの成功証拠に使わない。
- browser E2EのGLBはworkspace routeで読み、repoへコピーしない。fixtureがない環境では該当E2Eをskipする。
- Vite production bundleのchunk size warningは機能blockerではない。必要なら次段階でcode splittingを検討する。
- Unity Editor/PlayModeはこのrepoのスコープ外。Three.js runtimeのunit/build/browser QAを正規検証とする。

- HUNYUAN3D_ASSET_PACK_DIR はMCP handoff pack rootのローカル絶対パスとしてVite起動時だけ指定する。ブラウザURLには絶対filesystem pathを渡さず、?pack=/generated-pack/game_index.jsonを使う。
- Viteの /generated-pack/ mountはGET/HEAD専用。pack root外のrealpath、path traversal、絶対パス、URI scheme、backslashを拒否する。
- per-asset asset_manifest.json の artifacts[].path は、そのmanifestの所在URLに対する相対URIとして解決する。generated packのindex階層やサイトルートを基準にしない。
- fixture testは一時ディレクトリにgame index、per-asset manifest、GLB bytesを作り、生成物をrepoへコピーしない。
