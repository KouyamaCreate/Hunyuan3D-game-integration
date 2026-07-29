# テスト計画

## 目的

共通マニフェストから Unity の import / Prefab / Scene / PlayMode / batch build までを、工程ごとに再実行できることを確認する。大容量アセットはテストリポジトリへ入れない。

## レベル

| レベル | 対象 | 実行方法 | 完了条件 | 現状 |
| --- | --- | --- | --- | --- |
| T0 | JSON構文・マニフェスト規約 | `python3 -m unittest discover -s Tests -v` | v1正常fixture、正本必須項目、トップレベルUnity値、Artifactパス/hash、旧v0移行を検証 | 実行済み、8件成功 |
| T1 | Unity C# API互換 | Unity 2022.3 Managed API参照でEditor assemblyをコンパイル | コンパイルエラー0 | 実行済み、成功 |
| T2 | Editor import | 変換済み `FBX` と manifest を `Assets/` に配置し `Hunyuan3D/Rebuild Prefabs From Manifests` | Prefab、Material、指定Collider、Animator割当が再現される | 実アセット待ち |
| T3 | Scene PlayMode | `Bootstrap.unity` を開いて Play、ログを収集 | `PlayMode probe passed`、Console Error 0 | Unityライセンス接続待ち |
| T4 | batch build | `Hunyuan3DBatchBuild.Perform` を `-batchmode` で実行 | validation report、build report、成果物が生成される | Unityライセンス接続待ち |

## T2 の確認項目

- マニフェストの `consumer_overrides.unity.model_path` が `Assets/` 以外を指していない
- 正本必須項目が欠けていない、`schema_version` が `1.0.0` である
- `artifacts[].path` が相対パス、`sha256` がプレフィックスなし64桁hexである
- トップレベルにUnity固有値を追加すると拒否される
- GLB の追加マテリアルが欠けていない
- `collider=mesh` は MeshFilter ごとの MeshCollider、`box` はルート BoxCollider、`none` は追加なし
- Controller の存在時だけ Animator を割り当てる
- 変換済みモデルがない状態ではエラー終了せず、待機警告になる

## T3 / T4 の失敗記録

Unity Editor の `2022.3.44f1` を一時コピーへ `-batchmode -quit -nographics` で起動したところ、Editor 自体は起動情報を出したが、`LicenseClient-koseiyamamoto` IPC channelが存在せず、Licensing Client待機60秒後に `IPC channel to LicensingClient doesn't exist; aborting`、exit code 199で終了した。実環境でライセンス接続が利用できるようになったら、T3、T4を順に再実行する。

## 2026-07-29 cross-consumer verification

- `tests/fixtures/canonical_asset_manifest.json` をThree.jsとUnityの両consumerで共有するroot integration testを追加した。
- Unity Editorのlicense IPC blockerは解消していないため、今回もUnity static validatorまでを実行対象とする。

## 2026-07-29 final verification

- 正式repoの `./scripts/test_all.sh` が成功した。root共有fixture 2件、Unity静的test 8件、Three.js test 5件、Vite buildを確認済み。
- Unity EditorのT3/T4は、`LicenseClient-koseiyamamoto` IPC channel不存在後に60秒timeoutし、exit code 199で終了したため未実行。ライセンス接続可能な環境で再実行する。
