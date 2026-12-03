# コントリビューションガイド / Contributing

不具合の報告や提案は [Issues](https://github.com/sakura-md/sakura-md/issues) へどうぞ。
Bug reports and suggestions are welcome in [Issues](https://github.com/sakura-md/sakura-md/issues), in Japanese or English.

## Pull Request

1. 大きな変更は、先に Issue で相談してください。
2. 開発の手順は [docs/development.md](docs/development.md) を見てください。
3. `npm run check` が通ることを確かめてください。サクラエディタでの動作に関わる変更は `npm run test:sakura` も実行してください。
4. 利用者に見える変更は `CHANGELOG.md` の「Unreleased」に書いてください。

CI は Windows Server 2022 と 2025 の両方で JScript の差分テストとサクラエディタでの E2E テストを実行します。

main ブランチはルールセット「Protect main」で保護されています。変更はすべて Pull Request で入れます。
マージの条件は次のとおりです。

- CI の 3 つのジョブがすべて成功していること（Lint and unit tests、JScript and Sakura Editor の windows-2022 と windows-2025）。
- ブランチが main の最新に追いついていること。
- レビューのコメントがすべて解決済みであること。

マージはスカッシュのみです。

## 方針

- Markdown の解釈は markdown-it に任せ、独自の解析を書かない（[ADR 0001](docs/adr/0001-markdown-parser.md)）。
- サクラエディタの中で完結させる。ブラウザーや外部プログラムを使わない。
- 特定のケースだけを通す分岐や、エラーの握りつぶしで問題を隠さない。原因から直す。
