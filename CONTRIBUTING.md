# コントリビューションガイド / Contributing

不具合の報告や提案は [Issues](https://github.com/tommykey0925/sakura-md/issues) へどうぞ。
Bug reports and suggestions are welcome in [Issues](https://github.com/tommykey0925/sakura-md/issues), in Japanese or English.

## Pull Request

1. 大きな変更は、先に Issue で相談してください。
2. 開発の手順は [docs/development.md](docs/development.md) を見てください。
3. `npm run check` が通ることを確かめてください。サクラエディタでの動作に関わる変更は `npm run test:sakura` も実行してください。
4. 利用者に見える変更は `CHANGELOG.md` の「Unreleased」に書いてください。

CI は Windows Server 2022 と 2025 の両方で JScript の差分テストとサクラエディタでの E2E テストを実行します。

## 方針

- Markdown の解釈は markdown-it に任せ、独自の解析を書かない（[ADR 0001](docs/adr/0001-markdown-parser.md)）。
- サクラエディタの中で完結させる。ブラウザーや外部プログラムを使わない。
- 特定のケースだけを通す分岐や、エラーの握りつぶしで問題を隠さない。原因から直す。
