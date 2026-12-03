# 0002: Build ES3 scripts with Babel, es5-shim and es-shims, and test them differentially

- Status: accepted
- Date: 2026-12-03

## Context

The sources are modern ES modules so that they can be tested with Node and read by
contributors. Sakura Editor runs ECMAScript 3 (see ADR 0001). The gap has two parts:

- **syntax** (`let`, classes, arrow functions, reserved words as property names, ...)
- **built-ins** (`Map`, `String.prototype.startsWith`, ES5 array methods, `Uint16Array`, ...)

The first prototype closed the gap with hand-written polyfills and an es5-sham wrapper. Those
were reviewed against the official recommendations before production, and replaced.

## Decision

`scripts/lib/jscript-bundle.mjs` builds every handler as follows.

1. **rollup** bundles the entry with `@rollup/plugin-node-resolve` in browser mode (JScript is not
   Node; the `browser` field keeps Node-only modules such as `util` out) and
   `@rollup/plugin-commonjs`.
2. **Babel, per app module** (our code and markdown-it with its dependencies):
   - `@babel/preset-env` with `targets: { ie: '8' }`: IE 8 (JScript 5.8) is the newest target
     whose engine, like Windows Script Host's JScript, implements ECMAScript 3 only.
   - Babel assumptions that keep `Object.defineProperty` out of the output
     (`setClassMethods`, `noClassPrototypeAssign`, ...). Each holds for the bundled code.
   - `babel-plugin-polyfill-es-shims` with `method: 'usage-pure'`. This is how Babel 8 recommends
     adding polyfills ("To inject polyfills, you can use babel-plugin-polyfill-corejs3
     directly"); the es-shims provider is used instead of core-js (see below). `usage-pure`
     imports a polyfill only where the code uses it and never modifies globals.
3. **es5-shim** is bundled first and installs the ES5 built-ins it documents. The es-shims
   provider is told not to inject second copies of those.
4. **@rollup/plugin-inject** gives app modules a read-only `Uint16Array` ponyfill
   (`src/es3/uint16array.js`): entities' decode tables are built once and then only read.
   A complete typed array cannot exist in ES3, because element writes need accessors.
5. **Babel over the whole bundle**:
   - `@babel/plugin-transform-jscript`, the official fix for JScript's named function
     expression bug. Without it, es-abstract broke: the function name leaked into the enclosing
     scope and shadowed the module variable.
   - The official ES3 plugins: member-expression literals, property literals and reserved words.
   - Two small project passes. One renames bindings with non-ASCII names, because JScript
     rejects `\uXXXX` escapes in identifiers. The other rewrites computed reads `o[k]` to
     `__idx(o, k)`, because ES3 has no string index reads. No existing tool covers either.
6. **Gates**: acorn must parse the output as ECMAScript 3, and the file must be pure ASCII. The
   build fails on any rollup warning, such as a polyfill package that is not installed, and on
   a bundled dependency whose license is not permissive (`rollup-plugin-license`). That plugin
   also collects `THIRD_PARTY_NOTICES.txt`.

## Rejected alternatives

- **core-js** (via `babel-plugin-polyfill-corejs3`): measured on Windows Script Host, its
  `Object.create` fallback needs an ActiveX `htmlfile` document, which WSH cannot drive ("この
  コマンドはサポートされていません"). Its typed-array modules also need `ArrayBuffer`. core-js
  says it "tries to support all possible JS engines with ES3 support", but "some accessors can
  properly work only from ES5".
- **es5-sham**: its own README warns that the shams "cause many ES5 methods to silently fail".
- **Hand-written polyfills** (prototype): replaced by maintained, spec-tested es-shims packages.
- **Global installation** (`usage-global`): Sakura's global object is not extensible, so global
  constructors such as `Map` cannot be installed.

## Verification

- `npm run test:jscript` bundles `test/jscript/harness.js` with the same toolchain and runs it
  on Windows Script Host, or with `--host sakura` inside Sakura Editor. It requires the same
  output as Node for:
  - the 652 CommonMark examples (rendered with the CommonMark preset and with the plugin's own
    configuration)
  - the outline, the table formatter and the reader view (with one-column and two-column box
    drawing) over every example and fixture
  - reader session files, including the header written before the rename (ADR 0005)

  That is 3930 cases. 3926 are identical, and 4 are the documented deviation from ADR 0001
  (example 540 in the two HTML renderings and the two reader views).

- CI runs it on Windows Server 2022 (jscript.dll, reports JScript 10.8.16384) and Windows Server
  2025 (JScript9Legacy, reports 11.0.16384), the two JScript implementations users have. Windows
  11 24H2 and later use JScript9Legacy in place of jscript.dll (Microsoft KB 5105752).

## Cost

Each handler is about 580 KB, of which most is es-abstract, shared by the es-shims packages.
Loading and compiling it takes about 60 ms on JScript. That is acceptable for commands the user
runs on demand.

## Sources

- Babel 8, polyfill options moved to the polyfill providers: https://babeljs.io/docs/babel-preset-env
- Babel assumptions: https://babeljs.io/docs/assumptions
- babel-plugin-polyfill-es-shims: https://github.com/babel/babel-polyfills/tree/main/packages/babel-plugin-polyfill-es-shims
- @babel/plugin-transform-jscript: https://babeljs.io/docs/babel-plugin-transform-jscript
- es5-shim (including the es5-sham warning): https://github.com/es-shims/es5-shim
- es-map ("works as far down as ES3"): https://github.com/es-shims/Map
- core-js README: https://github.com/zloirock/core-js
- @rollup/plugin-inject: https://github.com/rollup/plugins/tree/master/packages/inject
- rollup-plugin-license: https://github.com/mjeanroy/rollup-plugin-license
- JScript9Legacy as the default JScript engine: https://techcommunity.microsoft.com/blog/windows-itpro-blog/jscript9legacy-scripting-engine-now-enabled-by-default/4431326
- Microsoft KB 5105752 (Windows 11 24H2, 25H2, Windows Server 2025): https://support.microsoft.com/help/5105752
