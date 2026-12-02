// Bundles an ES module entry into one script that runs on Windows JScript (ECMAScript 3), the
// engine Sakura Editor uses for WSH plugins. The reasoning behind every step, with sources, is
// in docs/adr/0002-es3-toolchain.md. In short:
//
//   rollup        resolves and bundles (browser field on: JScript is not Node)
//   Babel (pre)   per app module: preset-env syntax lowering for IE 8 (= JScript 5.8) and
//                 babel-plugin-polyfill-es-shims (usage-pure) for missing built-ins; es5-shim
//                 is bundled first and supplies the ES5 built-ins it documents
//   inject        a read-only Uint16Array ponyfill (no ES3 polyfill can exist)
//   Babel (post)  over the whole bundle: JScript named-function-expression fix, ES3 property
//                 and reserved-word quoting, ASCII-only identifiers, string index reads
//   gates         acorn must parse the result as ECMAScript 3; the file must be pure ASCII
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';
import nodeResolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import inject from '@rollup/plugin-inject';
import license from 'rollup-plugin-license';
import { transformAsync } from '@babel/core';
import * as acorn from 'acorn';
import { escapeNonAscii, hasNonAscii } from './ascii.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** IE 8 runs JScript 5.8, the engine of Windows 10's WSH; newer engines are a superset in ES3 mode. */
export const TARGETS = { ie: '8' };

// Babel assumptions (https://babeljs.io/docs/assumptions) that keep ES5-only
// Object.defineProperty out of the output. Each holds for the bundled code: it does not
// reassign class prototypes, define accessors through class bodies or rely on spec-exact
// property attributes of computed/spread/class-field definitions.
const ASSUMPTIONS = {
  setClassMethods: true,
  noClassPrototypeAssign: true,
  setComputedProperties: true,
  setSpreadProperties: true,
  setPublicClassFields: true,
  noDocumentAll: true,
};

// Built-ins that es5-shim installs (its README "Shims" list, plus substr, which es5-shim.js
// fixes: "[bugfix, IE lt 9] IE < 9 substr() with negative value") and that the es-shims
// provider would otherwise inject a second copy of. es5-shim built-ins the provider has no
// polyfill for (Object.keys, Array.prototype.forEach, ...) are not listed: the provider
// rejects unknown names, which keeps this list honest.
const ES5_SHIM_EXCLUDES = [
  'Array.prototype.every',
  'Array.prototype.filter',
  'Array.prototype.indexOf',
  'Array.prototype.lastIndexOf',
  'Array.prototype.map',
  'Array.prototype.reduce',
  'Array.prototype.reduceRight',
  'Array.prototype.some',
  'Array.prototype.splice',
  'Date.now',
  'Date.prototype.toISOString',
  'Date.prototype.toJSON',
  'Number.prototype.toExponential',
  'parseInt',
  'String.prototype.split',
  'String.prototype.substr',
  'String.prototype.trim',
];

/** Directory of an installed package as Node resolves it from `fromDir` (node_modules lookup). */
function packageDir(name, fromDir) {
  for (let dir = fromDir; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    if (path.dirname(dir) === dir) throw new Error(`cannot find package ${name} from ${fromDir}`);
  }
}

/** Directories of a package and its production dependencies, transitively. */
function dependencyDirs(name, fromDir, seen = new Set()) {
  const dir = packageDir(name, fromDir);
  if (seen.has(dir)) return seen;
  seen.add(dir);
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  for (const dep of Object.keys(pkg.dependencies ?? {})) dependencyDirs(dep, dir, seen);
  return seen;
}

/**
 * Modules Babel lowers: this repository's own modules (outside node_modules) and markdown-it
 * with its dependencies. Polyfill packages (es5-shim, es-shims and their helpers) are already
 * written for ES3 and must not receive polyfills themselves.
 */
function appModulePatterns() {
  // Rollup plugins see ids with either separator (@rollup/pluginutils normalizes to "/").
  const dirPattern = (dir) =>
    dir
      .split(/[\\/]/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[\\\\/]') + '[\\\\/]';
  return [
    new RegExp(`^${dirPattern(ROOT)}(?!node_modules[\\\\/])`),
    ...[...dependencyDirs('markdown-it', ROOT)].map((dir) => new RegExp(`^${dirPattern(dir)}`)),
  ];
}

function babelPerModule(isAppModule) {
  return {
    name: 'babel-es3-lowering',
    async transform(code, id) {
      if (!isAppModule(id)) return null;
      const result = await transformAsync(code, {
        filename: id,
        babelrc: false,
        configFile: false,
        sourceType: 'module',
        targets: TARGETS,
        assumptions: ASSUMPTIONS,
        presets: [['@babel/preset-env', { modules: false }]],
        plugins: [['babel-plugin-polyfill-es-shims', { method: 'usage-pure', exclude: ES5_SHIM_EXCLUDES }]],
        sourceMaps: false,
      });
      return { code: result.code, map: null };
    },
  };
}

/** Virtual entry: es5-shim first, then the real entry (re-exporting it for test bundles). */
function es5ShimFirst(input) {
  const ID = '\0jscript-entry';
  return {
    name: 'es5-shim-first',
    resolveId: (id) => (id === ID ? ID : null),
    load: (id) => (id === ID ? `import 'es5-shim';\nexport * from ${JSON.stringify(input)};\n` : null),
  };
}

// JScript rejects \uXXXX escapes inside identifiers and the file must stay ASCII, so rename the
// bindings Babel derives from non-ASCII text (for example uids based on string literals).
function asciiIdentifiers() {
  return {
    visitor: {
      Scopable(p) {
        for (const name of Object.keys(p.scope.bindings)) {
          if (hasNonAscii(name)) p.scope.rename(name, p.scope.generateUid('u'));
        }
      },
      Identifier(p) {
        if (hasNonAscii(p.node.name)) throw p.buildCodeFrameError('non-ASCII identifier without a binding');
      },
    },
  };
}

// JScript (ES3) returns undefined for "abc"[1]; ES5 made string index reads standard. Every
// computed member read o[k] becomes __idx(o, k), which uses charAt for strings and plain
// property access otherwise. Writes, deletes, calls and for-in targets are left alone.
const STRING_INDEX_HELPER =
  'function __idx(o, k) { return typeof o === "string" && typeof k === "number" ? (k >= 0 && k < o.length && k % 1 === 0 ? o.charAt(k) : undefined) : o[k]; }';

function jscriptStringIndex({ types: t, template }) {
  return {
    visitor: {
      Program: {
        enter(p) {
          if (p.scope.hasBinding('__idx')) throw p.buildCodeFrameError('__idx is already bound');
        },
        exit(p) {
          const [helper] = p.unshiftContainer('body', template.statement.ast(STRING_INDEX_HELPER));
          helper.skip();
        },
      },
      MemberExpression(p) {
        const node = p.node;
        if (!node.computed || t.isStringLiteral(node.property)) return;
        const parent = p.parent;
        if (t.isAssignmentExpression(parent) && parent.left === node) return;
        if (t.isUpdateExpression(parent) || t.isUnaryExpression(parent, { operator: 'delete' })) return;
        if (t.isCallExpression(parent) && parent.callee === node) return;
        if (t.isForXStatement(parent) && parent.left === node) return;
        p.replaceWith(t.callExpression(t.identifier('__idx'), [node.object, node.property]));
      },
    },
  };
}

/**
 * @param {object} options
 * @param {string} options.input absolute path of the ES module entry
 * @param {string} [options.name] global name for the entry's exports (test bundles)
 * @param {(dependencies: object[]) => void} [options.onDependencies] receives the bundled
 *   third-party packages with their license texts
 * @returns {Promise<string>} the ES3 script
 */
export async function bundleForJScript({ input, name, onDependencies }) {
  const appModules = appModulePatterns();
  const isAppModule = (id) => !id.startsWith('\0') && appModules.some((pattern) => pattern.test(id));
  const ponyfills = path.join(ROOT, 'src/es3');
  const plugins = [
    es5ShimFirst(input),
    nodeResolve({ browser: true }),
    babelPerModule(isAppModule),
    commonjs({ requireReturnsDefault: 'auto' }),
    // Only app modules get the ponyfill; es-shims' own typed-array detection must see the real
    // (absent) global.
    inject({
      include: appModules,
      exclude: [/[\\/]src[\\/]es3[\\/]/],
      Uint16Array: path.join(ponyfills, 'uint16array.js'),
    }),
  ];
  if (onDependencies) {
    plugins.push(
      license({
        thirdParty: {
          multipleVersions: true,
          allow: {
            test: '(MIT OR ISC OR BSD-2-Clause OR BSD-3-Clause OR Apache-2.0)',
            failOnUnlicensed: true,
            failOnViolation: true,
          },
          output: { file: path.join(ROOT, 'dist/.licenses.tmp'), template: (deps) => (onDependencies(deps), '') },
        },
      }),
    );
  }
  const warnings = [];
  const bundle = await rollup({
    input: '\0jscript-entry',
    plugins,
    onwarn(warning) {
      // es-abstract and friends have internal require cycles; they are resolved lazily by the
      // CommonJS plugin and are not a problem. Anything else fails the build.
      if (warning.code === 'CIRCULAR_DEPENDENCY' && warning.ids.every((id) => id.includes('node_modules'))) return;
      warnings.push(`${warning.code}: ${warning.message}`);
    },
  });
  const { output } = await bundle.generate({
    format: 'iife',
    name,
    freeze: false,
    generatedCode: { preset: 'es5', symbols: false },
  });
  await bundle.close();
  if (warnings.length > 0) throw new Error(`rollup warnings:\n${warnings.join('\n')}`);

  const post = await transformAsync(output[0].code, {
    babelrc: false,
    configFile: false,
    sourceType: 'script',
    comments: false,
    // Always pretty-print: the plugin files are meant to be readable when an error points into them.
    compact: false,
    plugins: [
      '@babel/plugin-transform-jscript',
      '@babel/plugin-transform-member-expression-literals',
      '@babel/plugin-transform-property-literals',
      '@babel/plugin-transform-reserved-words',
      asciiIdentifiers,
      jscriptStringIndex,
    ],
  });
  // Non-ASCII characters are left only in strings and regexps now, where escapes are valid.
  const code = escapeNonAscii(post.code);

  if (hasNonAscii(code)) throw new Error('bundle is not ASCII');
  try {
    acorn.parse(code, { ecmaVersion: 3, sourceType: 'script' });
  } catch (error) {
    const line = code.split('\n')[error.loc.line - 1];
    throw new Error(`bundle is not ECMAScript 3: ${error.message}\n> ${line.trim().slice(0, 200)}`, { cause: error });
  }
  return code;
}
