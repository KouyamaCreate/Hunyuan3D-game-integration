# 保留事項

- サンプル GLB は大容量成果物をリポジトリに含めないため、MCP v1の相対artifact pathを保ったまま `consumer_overrides.threejs.uri` にThree.js公式サンプルURIを設定している。実運用ではここを `Hunyuan3D-workspace` の配信経路へ差し替える。
- 敵・小物・部屋は今回の最小縦切りではprocedural preview。Blender Processorの処理済みGLBが揃った段階で、各単一asset_manifestのartifactとThree.js overrideを更新する。
- ブラウザやネットワークが外部サンプルGLBを取得できない場合は、proxy表示に切り替えてQAと操作確認を継続する。
- `game_index.json` はゲーム固有の一覧・役割を持つため、MCPの正本manifestへ統合しない。
- Three.js vertical sliceは`Signal Run`へ拡張した。実2mv PBR heroを外部fixtureから読み込み、3 signal core収集、60秒タイマー、sentinel危険、score、勝敗、restartを同一画面で扱う。生成物、node_modules、実GLBはrepoへ追加しない。
- Unity Editorは引き続きLicensing Client IPC blocker。今回のゲーム検証はThree.jsのunit/build/browser経路に限定し、Unity Editor起動を待機しない。
