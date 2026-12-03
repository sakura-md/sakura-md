# 0004: Reader view as plain text, toggled in the same window

- Status: accepted
- Date: 2026-12-03

## Context

Users want to read a Markdown document comfortably without leaving Sakura Editor and without
a browser. Sakura can only show text in one font size, with colors, bold and underline, so
the closest established form is the one terminal Markdown viewers use. glow is the best known
of them; it renders with glamour, and both run in the same constraints.

A live preview that follows every edit was ruled out with the maintainer. The plugin API has
no event for document changes, so following edits would need polling. Preview on demand is
also how glow and Emacs markdown-mode work.

## Decisions

### Rendering

`src/core/reader.js` renders markdown-it's tokens (the parser of ADR 0001) to text. It follows
the conventions of glamour's styles:

- `#` heading prefixes
- `•` bullets
- a `│ ` gutter for block quotes
- link text followed by the URL
- `Image: alt → url`
- tables drawn with box-drawing lines

Inline markup keeps its marks (`**`, `*`, `~~`, backticks), as in glamour's style for
terminals without colors. Sakura colors text through regex keywords over the line, so the marks
are what makes the styled spans findable. Sakura also cannot hide characters.

Code blocks get a `┃ ` gutter so that their lines can be colored too. Soft line breaks are
kept. CommonMark allows rendering them as line endings, and joining lines would put stray
spaces into Japanese text.

Box-drawing characters and `•` are one or two columns wide depending on the font. Table
padding and column widths are therefore multiples of the measured width of `─`, which keeps
the lines aligned in both cases.

### Display: replace the document in the same window

The command closes the document ("閉じて(無題)", `FileClose`) and opens the reader file in view
mode (`FileOpen` with the view mode argument). Running it in the reader view reopens the
document with its character code and view mode, then puts the cursor back:

- where it was, if the reader view was not moved
- at the block that the reader view showed, otherwise

Showing the reader view in a second window was the first plan, but Sakura 2.4 cannot refresh
such a window cleanly:

- Opening a file that is already open only activates its window (`CLoadAgent::OnCheckLoad` →
  `CShareData::ActiveAlreadyOpenedWindow`).
- That window then notices the changed file and asks whether to reload it
  (`CAutoReloadAgent::CheckFileTimeStamp`, default `WU_QUERY`). No command changes that mode.
- A plugin can only act on its own window.

Replacing the document in the same window uses only documented commands and never asks. It is
also how note-taking apps switch between editing and reading.

Because the document is closed, a document with unsaved changes is not switched: closing it
would mean saving or discarding the changes. The user saves first. Untitled documents cannot
be reopened and are not switched either.

### Files

The reader text and a small session file (source path, character code, view mode, cursor,
block map) are written as UTF-16 with BOM. They go to `%TEMP%\sakura-md\<FNV-1a hash of the
path>\`, so documents with the same name in different folders do not collide. The reader file
is named `<document name>.mdreader`.

### Colors: an importable type setting

Plugins cannot set colors. The build therefore writes `reader-type.ini` (Japanese type name) and
`reader-type.en.ini` (English) in the format of Sakura's type export and import
(`CImpExpType`, `ShareData_IO_Type_One`). The type has:

- the `mdreader` extension
- wrapping at the window edge
- regex keywords and colors from glamour's light style
- no line numbers, ruler or whitespace marks
- the plugin's outline, so F11 lists the headings of the reader view

The user imports it once through タイプ別設定一覧 → インポート. A screenshot of the result is in
`docs/images/reader-view.png`.

## Consequences

- Escaped asterisks (`\*text\*`) render as `*text*` and are colored like emphasis. glamour's
  style for terminals without colors has the same limitation.
- The reader view reflects the saved document. "Update on save" is not needed, because the
  reader view and the document are never open at the same time.
- Table widths are measured with the font of the document's type. A reader type set to a
  different font may misalign tables.

## Sources

- glamour styles (notty, dark, light), v2.1.0: https://github.com/charmbracelet/glamour/tree/v2.1.0/styles
- CommonMark 0.31.2, soft line breaks: https://spec.commonmark.org/0.31.2/#soft-line-breaks
- Sakura Editor 2.4.3 sources:
  - `sakura_core/cmd/CViewCommander_File.cpp`
  - `sakura_core/agent/CLoadAgent.cpp`
  - `sakura_core/agent/CAutoReloadAgent.cpp`
  - `sakura_core/env/CSakuraEnvironment.cpp` (ExpandParameter `$U` and `$R`)
  - `sakura_core/typeprop/CImpExpManager.cpp`
  - `sakura_core/env/CShareData_IO.cpp`
  - `sakura_core/env/CRegexKeyword.cpp`
  - https://github.com/sakura-editor/sakura/tree/v2.4.3/sakura_core
- FNV hash: http://www.isthe.com/chongo/tech/comp/fnv/
