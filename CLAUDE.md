# sakura-md

サクラエディタ（Windows のテキストエディタ）用の Markdown プラグイン。
プラグインは Windows Script Host の JScript（ECMAScript 3）で動く。ソースは ES モジュールで書き、ビルドで ES3 に変換する。

## コマンド

- `npm run check`: lint、単体テスト、ビルド、JScript の差分テスト（Windows のみ）。変更後は必ず通す
- `npm run lint` / `npm run format`: ESLint と Prettier
- `npm test`: 単体テスト（node:test、`test/unit/`）
- `npm run build`: `dist/` にプラグインと zip を作る
- `npm run test:jscript`: Node と JScript で同じ入力を実行し、結果の一致を確かめる（Windows のみ）
- `npm run test:sakura`: サクラエディタ上の E2E テスト（Windows とサクラエディタが必要。`SAKURA_EXE` で場所を指定できる）

Linux（GitHub Actions の Claude など）では `test:jscript` と `test:sakura` は動かない。CI の Windows ジョブの結果を見る。

main は保護されていて直接 push できない（ルールセット「Protect main」）。
ブランチを作って Pull Request にする。マージには CI の 3 ジョブの成功、main への追従、コメントの解決が要る。マージはスカッシュのみ。

## 守ること

- Markdown の解析は markdown-it 14 に任せる。正規表現などで独自に解析しない（`docs/adr/0001-markdown-parser.md`）。
  markdown-it 15 以降は JScript で動かないので上げない。
- ブラウザーや外部プログラムを使わない。サクラエディタの中で完結させる。
- `src/core/` にサクラエディタの API（`Editor`、`Plugin`、`Outline`）を持ち込まない。API は `src/sakura/` のラッパー経由で使う。
- getter/setter、`Object.defineProperty`、`Symbol`、`Proxy`、正規表現の `u`/`y`/`s` フラグや名前付きグループ・後読みは ES3 に変換できないので使わない（`docs/development.md`）。
- 新しいロジックは `test/unit/` に単体テストを、`test/jscript/harness.js` に差分テストのケースを足す。
- ビルドの検査（ES3 構文、ASCII のみ、未解決 import、ライセンス）を緩めたり、テストの期待値を実際の出力に合わせて書き換えたりして失敗を隠さない。原因を直す。
- `scripts/lib/plugin-files.mjs` の `PLUGIN_ID` は変えない（利用者の設定が外れる）。
- 利用者に見える文言は日本語と英語の両方を `scripts/lib/plugin-files.mjs` に書く。README も `README.md`（日本語）と `README.en.md` の両方を直す。
- 利用者に見える変更は `CHANGELOG.md` の Unreleased に書く。
- 設計の判断を変えたときは `docs/adr/` に記録する。

## 構成

- `src/core/`: Markdown の解析と各機能のロジック
- `src/sakura/`: サクラエディタのマクロ API のラッパー
- `src/plugin/`: ハンドラー（`plugin.def` から呼ばれる入口。1 ファイルが 1 つの JScript になる）
- `scripts/`: ビルドとテストの実行
- `test/`: 単体テスト、差分テストのハーネス、フィクスチャ
