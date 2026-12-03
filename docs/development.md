# 開発ガイド

## 必要なもの

- Node.js（バージョンは [.node-version](../.node-version)）
- Windows（JScript での差分テストに Windows Script Host を使います）
- サクラエディタ 2.4.3（E2E テスト用。既定では `C:\Program Files (x86)\sakura\sakura.exe` を使います。
  別の場所にある場合は環境変数 `SAKURA_EXE` で指定します）

## コマンド

| コマンド               | 内容                                                                        |
| ---------------------- | --------------------------------------------------------------------------- |
| `npm ci`               | 依存パッケージを入れる                                                      |
| `npm run check`        | lint、単体テスト、ビルド、JScript の差分テストをまとめて実行する            |
| `npm run lint`         | ESLint と Prettier のチェック（`npm run format` で整形）                    |
| `npm test`             | 単体テスト（Node）                                                          |
| `npm run build`        | `dist/sakura-md/`（プラグインのフォルダー）と `dist/sakura-md-*.zip` を作る |
| `npm run test:jscript` | 同じ入力を Node と JScript で実行し、結果が一致することを確かめる           |
| `npm run test:sakura`  | ビルドしたプラグインをサクラエディタ上で動かす E2E テスト                   |

`npm run test:jscript -- --host sakura` とすると、Windows Script Host ではなくサクラエディタの中で差分テストを実行します。

サクラエディタを使うテストは、専用のプロファイル `sakura-md-test`（`-PROF` オプション）で起動します。
普段使っているサクラエディタの設定・履歴・開いているウィンドウには触れません。
プロファイルの設定の置き場所は、サクラエディタと同じ規則で決まります（`sakuraProfileFolder`）。

- インストーラーで入れた場合: `%APPDATA%\sakura\sakura-md-test\`（`sakura.exe.ini` の `MultiUser=1` による）
- zip を展開して使う場合（CI）: `sakura.exe` と同じフォルダーの `sakura-md-test\`

E2E テストは、リーダー表示の配色（`reader-type.ini` と `reader-type.en.ini`）も確かめます。
利用者と同じ手順（タイプ別設定一覧 → インポート → 新規追加 → OK）でインポートし、追加されたタイプにファイルの設定がすべて入っていることを照合します。
画面の操作は `scripts/lib/import-type.ps1` が行います。
ダイアログやボタンは、表示言語によらないコントロール ID で探します（英語版の Windows では、サクラエディタも英語で表示されます）。
インポートはタイプを追加するので、毎回空のプロファイル `sakura-md-test-import` で行います。
テストの間、サクラエディタのダイアログが画面に出ます。

## ソースの構成

| 場所                             | 内容                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| `src/core/`                      | Markdown の解析と各機能のロジック。サクラエディタの API は使わない（Node で単体テストする） |
| `src/sakura/`                    | サクラエディタのマクロ API（`Editor`、`Plugin`）と WSH のファイル操作の薄いラッパー         |
| `src/plugin/`                    | プラグインのハンドラー（`plugin.def` から呼ばれる入口）。1 ファイルが 1 つの JScript になる |
| `src/es3/`                       | ES3 で用意できない組み込みの代わり（ADR 0002）                                              |
| `scripts/build.mjs`              | ハンドラーのビルドと、`plugin.def`・ReadMe・ライセンス表記・zip の生成                      |
| `scripts/lib/jscript-bundle.mjs` | ES3（JScript）向けのビルド（ADR 0002）                                                      |
| `scripts/lib/plugin-files.mjs`   | `plugin.def` の内容（ID、メニュー名、メッセージ）                                           |
| `scripts/lib/reader-type.mjs`    | リーダー表示の配色（タイプ別設定のインポート用ファイル `reader-type.ini`）。ADR 0004        |
| `test/unit/`                     | 単体テスト                                                                                  |
| `test/jscript/`                  | 差分テストのハーネス（Node と JScript の両方で同じものを動かす）                            |
| `test/fixtures/`                 | テスト用の Markdown                                                                         |

設計上の判断とその理由は [docs/adr](adr) にあります。

## JScript で動かすためのルール

ソースは普通の ES モジュールで書き、ビルドが ES3 に変換します（ADR 0002）。
ただし、ES3 では表現できないものは変換できません。

- getter / setter、`Object.defineProperty`
- `Proxy`、`Symbol`、`WeakMap`、型付き配列への書き込み
- 正規表現の `u`・`y`・`s` フラグ、名前付きグループ、後読み
- グローバルオブジェクトへの追加（サクラエディタのグローバルは拡張できません）

これらを使うと、ビルドの検査（ES3 としての構文チェック、未解決の polyfill の検出）か、`npm run test:jscript` で失敗します。
新しい処理を足したら、`test/jscript/harness.js` にも入れて、Node と JScript で同じ結果になることを確かめてください。

## プラグインの ID

`scripts/lib/plugin-files.mjs` の `PLUGIN_ID` は、利用者のサクラエディタの設定（アウトライン解析方法やキー割り当て）がプラグインを参照するためのキーです。
**一度公開したら変えないでください。** 変えると、利用者の設定が外れます。

## リリース

1. `package.json` の `version` を上げ、`CHANGELOG.md` の「Unreleased」をそのバージョンの節にします。
2. 1 の変更を Pull Request で main に入れてから、main の最新のコミットに `v<バージョン>` のタグを付けて push します（例: `git tag v0.1.0 && git push origin v0.1.0`）。
3. Release ワークフローが、テスト・ビルド・SHA-256・ビルド来歴の証明（attestation）を済ませて、下書きのリリースを作ります。
4. 下書きを確認して公開します。

ダウンロードした zip は、次のコマンドで GitHub Actions でビルドされたものか確かめられます。

```sh
gh attestation verify sakura-md-0.1.0.zip --repo sakura-md/sakura-md
```
