# Notes

- Unity Editor/PlayMode/batch buildはUnity Licensing Client IPCが利用できる状態で再検証する。
- Three.jsの大きいbundle warningはcode splittingの性能改善候補であり、現在の機能blockerではない。
- GLB直接import packageのUnity採用はlicenseと保守性を評価してから決定する。
- Blender処理後の実GLBはLOD0/1/2を同一sceneに持つため、Three.js側で`mesh.lods`を1つの`THREE.LOD`へmappingする。metadata欠落時はnode名fallbackを使い、mapping不能時は元sceneへfallbackする。
- 実PBR GLBのThree.js検証は成功。Unityは同じmanifestの静的検証のみで、Editor実importはlicense IPC解消待ち。
- 2mv実GLBもThree.jsで検証済み。任意asset IDを描画し、同一GLB内のLOD0/1/2を`THREE.LOD`へmappingするbrowser E2Eを追加した。
- Three.js縦切りは`Signal Run`として、実2mv PBR heroを使う小規模ゲーム状態（ready/playing/won/lost）を持つ。3 core、60秒、sentinel、score、restartをUIとE2Eで実検証済み。
- ゲーム勝利E2Eは外部2mv fixtureをrouteする設計で、実GLBと生成物をrepoへ追加しない。最終の承認付きPlaywright再実行と勝利screenshot生成は親タスク側で行う。
