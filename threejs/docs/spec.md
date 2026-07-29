# Three.js Game 仕様

## 目的

Hunyuan3D から出力された GLB を、共通 `asset_manifest.json` だけで Three.js の小規模ゲーム「Signal Run」へ差し替え可能にする。実GLB、生成GLB、procedural proxyを同じゲームルールで動かしながら、ブラウザでアセットQAも確認できるようにする。

## スコープ

### シーン

- 1部屋（Validation bay）
- 1キャラクター（manifest の `hero`、サンプル GLB または proxy）
- 1敵（procedural preview）
- 4小物（signal console、crate、barrel、light rig）
- 3 signal core（収集目標）とpatrol sentinel（接触すると敗北）
- 床・壁の境界と2つの小物に対する簡易AABB衝突

### 入力と挙動

- `WASD` / 矢印キー: X/Z 平面上の移動
- `E`: 最寄りの操作対象が 1.8m 以内なら操作
- 右ペインの `Trigger console probe`: 操作対象の強制プローブ
- Start mission: ready状態からゲームを開始する
- Restartボタン: プレイヤー、収集物、スコア、タイマーを初期化して再開始する
- ゲーム開始後は60秒の制限時間で、全signal coreを集めると勝利、sentinel接触または時間切れで敗北
- スコアはsignal core 1個につき100点。画面にphase、score、timer、収集数、明確な結果を表示する
- カメラはプレイヤーを追従し、初期視点は3/4視点

## Manifest契約

MCPの正本契約v1をThree.js側でも利用する。`public/manifest/asset_manifest.json` と `public/manifest/assets/*/asset_manifest.json` は、1ファイル1アセットの `schema_version: "1.0.0"` manifest とする。必須フィールドは `asset_id`、`revision`、`category`、`stage`、`coordinate_system`、`artifacts[]`。artifactsの `path` はMCP契約どおり相対パスで、`../`、絶対パス、ホームパスを許可しない。

複数アセットのゲーム側一覧と役割は `public/manifest/game_index.json` に分離する。Three.js実行時に必要なURI、表示高さ、spawn位置、proxy種別、期待QA条件は、単一manifest内の `consumer_overrides.threejs` に置く。実行コードは game index → 各単一manifest → 正規化済みruntime asset の順に読み込む。

大容量モデル、テクスチャ、生成物はGitにコミットしない。実成果物は共通 `Hunyuan3D-workspace` に置き、MCP manifestの相対artifact pathとThree.js consumer overrideを環境に合わせて差し替える。

旧版の複数アセット集約形式は `public/manifest/legacy/asset_manifest.multi-asset.v0.json` に保存し、`src/manifest.js` の `loadManifest` / `adaptLegacyAsset` で読み取り互換を提供する。新規経路では `loadGameManifests` を使う。

## QA

GLB読込後に次を検査する。

- mesh primitive の存在
- `MeshStandardMaterial` / `MeshPhysicalMaterial` の存在
- PBRテクスチャ参照の存在（指定時）
- skeleton の bone 数（指定時）
- animation clip 数（指定時）
- bounding box の高さによる異常スケール
- ロード失敗時のフォールバックと警告

### LOD

`mesh.lods`の`level`と`node`をGLB内のLOD nodeへ対応付け、対応するnodeを1つの`THREE.LOD`へ移す。`distance`または`switch_distance`がない場合の既定切替距離はlevel×10mとする。metadataがない場合は`LOD0`/`LOD1`/`LOD2`というnode名から推測し、QAへfallback warningを出す。対応付け不能時は元sceneを保持し、`duplicateRenderNodes`を0にできない場合はQA warningとする。

## 非目標

- 任意形状の完全自動リギング
- 生成素材のライセンスを法的に保証すること
- 物理エンジン相当の衝突・ナビゲーション
- バイナリアセットをこのリポジトリに集約すること
