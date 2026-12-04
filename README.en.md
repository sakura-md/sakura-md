# sakura-md

[![CI](https://github.com/sakura-md/sakura-md/actions/workflows/ci.yml/badge.svg)](https://github.com/sakura-md/sakura-md/actions/workflows/ci.yml)

A Markdown plugin for [Sakura Editor](https://sakura-editor.github.io/), a Japanese text editor for Windows.
Everything happens inside the editor: no browser, no external application.
It is an unofficial plugin, not part of the Sakura Editor project.

[日本語](README.md)

## Features

- **Heading outline**: shows the Markdown headings as a tree in Sakura's outline window.
  Lines that only look like headings (`#` in code blocks, `#tags`) are left out.
- **Table formatter**: aligns the columns of the GFM table at the cursor.
  Column widths come from the editor's own character widths, so tables with East Asian
  characters line up on screen.
- **List continuation**: Enter in a list or a block quote starts the next line with `-`, `2.`, `>`
  and the like. Enter on an item with nothing but its marker removes the marker and leaves the list.
- **Reader view**: switches the document to easy-to-read text with colored headings and tables
  drawn with lines, in the spirit of [glow](https://github.com/charmbracelet/glow) in the terminal.

![Reader view](docs/images/reader-view.png)

Markdown is parsed with [markdown-it](https://github.com/markdown-it/markdown-it) (CommonMark).
Tables are formatted in the same style as [Prettier](https://prettier.io/).

## Requirements

- Sakura Editor 2.4 or later
- Windows 10 or 11 (the plugin runs on Windows Script Host JScript)

## Install

1. Download `sakura-md-<version>.zip` from [Releases](https://github.com/sakura-md/sakura-md/releases).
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

### List continuation

In **File type settings → Screen**, set **Smart-Indent** to **Markdown (sakura-md)**.
Enter on a list item or a quoted line then starts the next line with the same kind of marker:

```text
Before Enter (| is the cursor)    After Enter
- item|                           - item
                                  - |
1. item|                          1. item
                                  2. |
> quote|                          > quote
                                  > |
- [ ] todo|                       - [ ] todo
                                  - [ ] |
- parent                          - parent
  - nested|                         - nested
                                    - |
```

Enter on an item with nothing but its marker removes the marker and leaves the list. A nested
item becomes the next item of the outer list instead.

```text
Before Enter                      After Enter
- item                            - item
- |                               |
- parent                          - parent
  - nested                          - nested
  - |                             - |
```

- Ordered lists get the next number (`9.` is followed by `10.`, `09.` by `10.`). Later items are not renumbered.
- A checked task (`- [x]`) is followed by an unchecked one (`- [ ]`).
- Enter in the middle of an item moves the text after the cursor behind the new marker.
- Nothing is added in code blocks, HTML blocks, headings or tables (Sakura's auto indent stays as is).
- One undo (Ctrl+Z) removes the added marker only; a second one removes the line break too.
- Every Enter parses the whole document, so in documents of thousands of lines Enter takes a moment.

### Reader view

Once, import the reader view colors (a file type setting):

1. In **Common Settings → Plugin**, click **Open Folder** and find `reader-type.en.ini` in the `sakura-md`
   folder (the same file is in the downloaded zip).
2. In **File type list**, click **Import** and choose `reader-type.en.ini`.
3. In **Import Document Type Settings**, keep **New Add** selected and click **OK**. This adds the type
   "Markdown reader (sakura-md)".
4. In **Common Settings → Function Key**, choose **Plugin** as the **Category** and assign a key to
   **Toggle Markdown reader view**.

Press the key in a Markdown document to switch the same tab to the reader view (read-only view mode).
Press it again to return to the document.

- The cursor follows the part you were reading. If you did not move in the reader view, it returns to where it was.
- A document with unsaved changes is not switched; save it first.
- The reader view replaces the document in the same tab instead of following it in another tab, because Sakura
  Editor cannot make another tab reload a file without asking ([ADR 0004](docs/adr/0004-reader-view.md)).
- Bold and emphasis keep their `**` and `*` marks and are shown with color, bold and underline, because Sakura
  Editor cannot hide part of the text.
- Reader files are written to the temporary folder (`%TEMP%\sakura-md`).
- The reader view works without the colors too. The imported type also uses the plugin's outline, so F11 lists the
  headings in the reader view.

## Development

See [docs/development.md](docs/development.md) and the decision records in [docs/adr](docs/adr).

## License

[MIT](LICENSE). The plugin zip bundles third-party libraries; their licenses are in `THIRD_PARTY_NOTICES.txt` inside the zip.
