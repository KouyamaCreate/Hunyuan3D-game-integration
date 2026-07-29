# Contributing

Issueとpull requestを歓迎します。

1. 変更目的と対象consumer（Three.js、Unity、共通contract）を説明する
2. contract変更時は`schemas/`、両consumer、docs、testを同時に更新する
3. model weight、生成GLB、画像、Unity cache、build、秘密情報をcommitしない
4. 次を実行する

```bash
npm --prefix threejs ci
./scripts/test_all.sh
npm --prefix threejs run test:e2e
```

third-party codeやassetを追加する場合は、出典、version、license、再配布可否を`THIRD_PARTY_NOTICES.md`へ記録してください。独自contributionはroot MIT Licenseの条件で提供されます。
