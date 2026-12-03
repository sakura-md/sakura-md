# 0001: Parse Markdown with markdown-it 14 running on Sakura Editor's JScript

- Status: accepted
- Date: 2026-12-03

## Context

The plugin has to understand Markdown inside Sakura Editor without a browser or an external
program. Writing a Markdown parser would be reinventing the wheel, and partial regex-based
parsing gets CommonMark wrong (headings in code blocks, setext headings, containers).

Sakura Editor's plugins run on Windows Script Host. Sakura creates the scripting engine from the
ProgID `JScript` (sakura_core/macro/CWSH.cpp; the JScript9 engine is a build option that release
builds do not enable). Measured in Sakura 2.4.3 on Windows 11, the engine reports itself as
JScript 11.0.16384 and implements ECMAScript 3: no `Array.prototype.forEach`, no `JSON`, no
`Object.defineProperty` on plain objects, no string index reads (`"abc"[1]` is `undefined`).
Sakura's global object is also not extensible from script.

VBScript was not considered: Microsoft is removing it from Windows. DLL plugins were not an
option: Sakura 2.4 implements only WSH plugins ("現在はwshのみ" in the plugin help).

## Options

Each candidate was bundled and run against the CommonMark spec examples (commonmark-spec 0.31.2,
652 examples) on Windows Script Host and inside Sakura (`sakura.exe -M`).

| Parser             | Result on JScript                                                            |
| ------------------ | ---------------------------------------------------------------------------- |
| marked 18          | fails: needs RegExp `u` flag and named groups, which no transpiler can lower |
| markdown-it 15     | fails: getters in classes and typed arrays beyond what can be polyfilled     |
| **markdown-it 14** | **runs**: same results as Node apart from one documented engine deviation    |

markdown-it 14.x is maintained in parallel with 15.x (14.3.3 at the time of writing).

## Decision

Use markdown-it 14 (CommonMark plus the GFM table and strikethrough extensions) for every
feature, through one parser configuration (`src/core/markdown.js`). Dependabot ignores major
updates of markdown-it (see `.github/dependabot.yml`); moving to a later major version needs a
new run of the differential test and an update of this record.

The only difference from Node is CommonMark example 540: JScript's `toUpperCase` does not apply
Unicode SpecialCasing, so a link label `[ẞ]` does not match `[SS]`. The differential test
(`scripts/test-jscript.mjs`) accepts this case only while a probe shows the engine still behaves
this way.

## Sources

- Sakura Editor plugin help, "プラグイン定義ファイル等" (installed `plugin.chm`)
- Sakura Editor source, sakura_core/macro/CWSH.cpp: https://github.com/sakura-editor/sakura/blob/v2.4.3/sakura_core/macro/CWSH.cpp
- markdown-it: https://github.com/markdown-it/markdown-it
- CommonMark spec 0.31.2: https://spec.commonmark.org/0.31.2/
- VBScript deprecation: https://learn.microsoft.com/windows/whats-new/deprecated-features
