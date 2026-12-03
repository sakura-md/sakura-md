# sakura-md

[![CI](https://github.com/tommykey0925/sakura-md/actions/workflows/ci.yml/badge.svg)](https://github.com/tommykey0925/sakura-md/actions/workflows/ci.yml)

A Markdown plugin for [Sakura Editor](https://sakura-editor.github.io/), a Japanese text editor for Windows.
Everything happens inside the editor: no browser, no external application.

[日本語](README.md)

## Features

- **Heading outline**: shows the Markdown headings as a tree in Sakura's outline window.
  Lines that only look like headings (`#` in code blocks, `#tags`) are left out.
- **Table formatter**: aligns the columns of the GFM table at the cursor.
  Column widths come from the editor's own character widths, so tables with East Asian
  characters line up on screen.

Markdown is parsed with [markdown-it](https://github.com/markdown-it/markdown-it) (CommonMark).
Tables are formatted in the same style as [Prettier](https://prettier.io/).

## Requirements

- Sakura Editor 2.4 or later
- Windows 10 or 11 (the plugin runs on Windows Script Host JScript)

## Install

1. Download `sakura-md-<version>.zip` from [Releases](https://github.com/tommykey0925/sakura-md/releases).
2. In Sakura Editor, open **Common Settings** and select the **Plugin** tab.
   (Labels are those of Sakura's English UI; the Japanese UI shows 共通設定 → プラグイン.)
3. Check **Enable Plugin Feature**.
4. Click **Install ZIP Plugin** and choose the zip.
5. Click **OK**, then close every Sakura Editor window and start it again
   (plugins are loaded when the editor starts).

## Usage

### Heading outline

In **File type settings → Screen**, set **Outline Analysis Method** to **Markdown (sakura-md)**.
Press **F11** to show the outline.

### Table formatter

In **Common Settings → Function Key**, choose **Plugin** as the **Category**, select
**Format Markdown table** and assign a key with **Assign**. Put the cursor in a table and press the key.
One undo (Ctrl+Z) reverts the formatting.

- Widths follow the editor font, so tables with ambiguous-width characters (○, ①, α) may differ from Prettier's
  output while still lining up in the editor.
- Cell text is kept as written, and cells beyond the header's column count are kept.

## Development

See [docs/development.md](docs/development.md) and the decision records in [docs/adr](docs/adr).

## License

[MIT](LICENSE). The plugin zip bundles third-party libraries; their licenses are in `THIRD_PARTY_NOTICES.txt` inside the zip.
