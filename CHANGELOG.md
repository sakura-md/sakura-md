# Changelog

このプロジェクトの主な変更点を記録します。
形式は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/) に、バージョン番号は [Semantic Versioning](https://semver.org/lang/ja/) に従います。

## [Unreleased]

### Changed

- 名前を sakura-md から makuda に変えた。リポジトリは https://github.com/makuda-md/makuda に移る。
  プラグインのフォルダー名、配布する zip の名前、アウトライン解析方法の表示（Markdown (makuda)）、リーダー表示の一時フォルダー（`%TEMP%\makuda`）も変わる。
  プラグインの ID は変えていない。
  sakura-md を入れている場合は、サクラエディタをすべて閉じて plugins フォルダーの `sakura-md` を削除してから、makuda の zip を導入する（README の「sakura-md（0.1.x）から移行する場合」）。
  リーダー表示の配色は入れ直さなくてよい。sakura-md で開いたリーダー表示からも元の文書に戻れる。

## [0.1.1] - 2026-12-03

### Fixed

- リーダー表示の配色（reader-type.ini）をインポートすると、名前が「基本」で拡張子のないタイプになり、リーダー表示に使われなかった。
  0.1.0 でインポートした場合は、タイプ別設定一覧で後から追加された「基本」を削除してから、0.1.1 の reader-type.ini をインポートし直す。

### Changed

- リーダー表示のタイプで英文ワードラップを有効にした（英語の単語の途中で折り返さない）。

## [0.1.0] - 2026-12-03

### Added

- 見出しのアウトライン: Markdown の見出しをアウトライン解析ウィンドウにツリーで表示する。
- 表の整形: カーソル位置の GFM テーブルの列を、エディタの文字幅でそろえる。
- リーダー表示: Markdown を読みやすいテキストに切り替え、もう一度実行すると元に戻る。
  配色はタイプ別設定のインポート用ファイル（reader-type.ini）で入れる。

[Unreleased]: https://github.com/makuda-md/makuda/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/makuda-md/makuda/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/makuda-md/makuda/releases/tag/v0.1.0
