# 0005: Recognize YAML front matter with a markdown-it block rule of our own

- Status: accepted
- Date: 2026-12-04

## Context

Documents for Hugo, Jekyll, Obsidian and similar tools often start with YAML front matter:

```markdown
---
title: Hello
tags: [a]
---
```

CommonMark does not define front matter, so markdown-it reads it as Markdown: `title: Hello`
followed by `---` is a setext heading, and a YAML comment (`# comment`) is an ATX heading. The
outline listed them as headings, and the reader view showed them as headings (issue #4).

There is no specification of front matter, but the tools agree on Jekyll's definition for YAML:

- Jekyll 4.4.1: the first line is `---`, and a later `---` or `...` line closes the block
  (`YAML_FRONT_MATTER_REGEXP`). Both lines may end with whitespace.
- Pandoc: "a line of three hyphens (`---`) at the top and a line of three hyphens (`---`) or three
  dots (`...`) at the bottom".
- glow 3.1.0 removes front matter before rendering only when a second `---` line closes it.
- VS Code's Markdown preview (since May 2026): the first line is `---`, and a later `---` line
  closes the block. Without a closing line there is no front matter.

## Options

| Option                         | Result                                                                                                                                                                                                                                                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| markdown-it-front-matter 0.2.4 | An unclosed block runs to the end of the document, so a document that starts with a thematic break would lose all of its headings. It also opens on `----` and `--- text`, and its `...` check reads the wrong line. Last release April 2024. VS Code used it until May 2026 and replaced it with its own rule. |
| @mdit/plugin-frontmatter 0.1.0 | Needs markdown-it 15, which does not run on JScript (ADR 0001), and parses the YAML with js-yaml.                                                                                                                                                                                                               |
| **A block rule of our own**    | About 40 lines on markdown-it's block rule API, as `table-source.js` already does for tables (ADR 0003).                                                                                                                                                                                                        |

## Decision

`src/core/front-matter.js` adds a block rule `front_matter` to the parser configuration
(`src/core/markdown.js`), before markdown-it's own rules. It follows Jekyll's definition:

- The first line of the document is `---`. A later `---` or `...` line closes the block.
- Both lines start at the first column and may end with spaces or tabs.
- Without a closing line, there is no front matter and markdown-it reads `---` as usual.
- The rule runs only for the document itself. A block quote that starts with `> ---` has no
  front matter.

The rule only decides where the front matter ends. It reads markdown-it's line table and uses
its helpers (`skipSpacesBack`, `skipChars`, `getLines`), so markdown-it still parses the rest of
the document. The block becomes one `front_matter` token that holds the YAML text.

What each feature does with it:

- **Outline**: not listed, because it is not a heading.
- **Reader view**: not shown, as glow does (the reader view follows glow, ADR 0004). GitHub and
  VS Code show front matter as a table by default, but that needs a YAML parser.
- **Table formatter**: lines inside front matter are never a table.
- **HTML rendering** (tests only): nothing.

## Consequences

- CommonMark examples 96 (`---` / `Foo` / `---` / `Bar` / `---` / `Baz`) and 98 (`---` / `---`)
  now start with front matter. Jekyll, glow and VS Code read them the same way. The
  differential test runs the same configuration on Node and JScript, so it still requires
  identical results. The `commonmark` cases use markdown-it's plain CommonMark preset and are
  unchanged.
- A document that starts with a thematic break becomes front matter up to the next `---` or
  `...` line at the first column, as in Jekyll, glow and VS Code.
- TOML (`+++`) and JSON front matter, which Hugo also accepts, are not recognized.

## Sources

- Issue #4: https://github.com/sakura-md/sakura-md/issues/4
- Jekyll 4.4.1, `YAML_FRONT_MATTER_REGEXP`: https://github.com/jekyll/jekyll/blob/v4.4.1/lib/jekyll/document.rb
- Jekyll, front matter: https://jekyllrb.com/docs/front-matter/
- Pandoc, YAML metadata block: https://pandoc.org/MANUAL.html#extension-yaml_metadata_block
- glow 3.1.0, `RemoveFrontmatter`: https://github.com/charmbracelet/glow/blob/v3.1.0/utils/utils.go
- VS Code, front matter rule replacing markdown-it-front-matter: https://github.com/microsoft/vscode/commit/06115d9e8fbc5bfae917509a73cf7d394ae1f2d9
- markdown-it-front-matter: https://github.com/ParkSB/markdown-it-front-matter
- @mdit/plugin-frontmatter: https://www.npmjs.com/package/@mdit/plugin-frontmatter
- markdown-it 14.3.3, block state helpers: https://github.com/markdown-it/markdown-it/blob/14.3.3/lib/rules_block/state_block.mjs
- CommonMark spec 0.31.2, setext headings (examples 96 and 98): https://spec.commonmark.org/0.31.2/#setext-headings
