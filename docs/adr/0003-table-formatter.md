# 0003: Table formatter follows markdown-it for structure and Prettier for style

- Status: accepted
- Date: 2026-12-03

## Decision

- **What is a table, and where its rows are**: markdown-it's own GFM table rule decides this.
  `src/core/table-source.js` wraps the rule through markdown-it's public `ruler.at` API and only
  records each row's source and container prefix (`> `, list indentation). The formatter can
  never disagree with the outline or with rendering about what a table is.
- **How a row splits into cells**: the same rule as markdown-it's `escapedSplit` (a pipe after a
  backslash is escaped). Cell text is written back as is.
- **Output style**: Prettier's Markdown table style, the de-facto standard:
  - one space of padding and a minimum column width of 3
  - delimiter cells `---` / `:--` / `--:` / `:-:` stretched to the column width
  - centred cells padded with the extra space on the right
  - rows keep their own number of cells

  Unit tests use Prettier as the oracle (`test/unit/table.test.js`).

- **Width**: the editor's `GetStrWidth` macro function, so the table lines up in the font the
  user sees. Prettier counts East Asian Width instead, so the two outputs differ only for
  characters whose width depends on the font, such as ambiguous-width characters.
- **Editing**: one `InsText` over the table's lines. That is one undo step, and the line ending
  of the document is kept. An already formatted table is not touched, so it creates no undo step.

## Known differences from Prettier

- Prettier rewrites cell text (`*a*` to `_a_`, tabs to spaces); the formatter does not.
- For `\\|`, markdown-it treats the pipe as escaped, while Prettier (micromark) treats the
  backslash as escaped. The formatter follows markdown-it, the parser the plugin uses.

## Sources

- GFM tables: https://github.github.com/gfm/#tables-extension-
- markdown-it table rule: https://github.com/markdown-it/markdown-it/blob/14.1.0/lib/rules_block/table.mjs
- Prettier: https://prettier.io/
- Sakura Editor macro help, GetStrWidth / InsText (installed `sakura.chm`)
