// Differential test: runs test/jscript/harness.js natively on Node and, bundled with the
// plugin toolchain, on Windows JScript, and requires identical results for the CommonMark spec
// examples and the fixtures, apart from documented engine deviations.
//
//   node scripts/test-jscript.mjs                 # Windows Script Host (cscript)
//   node scripts/test-jscript.mjs --host sakura   # Sakura Editor's own WSH host (sakura.exe -M)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import spec from 'commonmark-spec';
import { bundleForJScript } from './lib/jscript-bundle.mjs';
import { es3Literal, runCscript, runSakuraMacro } from './lib/hosts.mjs';
import { run } from '../test/jscript/harness.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: options } = parseArgs({ options: { host: { type: 'string', default: 'cscript' } } });
if (!['cscript', 'sakura'].includes(options.host)) throw new Error(`unknown host ${options.host}`);

// Known differences between JScript and the ECMAScript spec that change a result. Each maps a
// case to a probe the runner reports, so a deviation is accepted only while the engine still
// shows it, and a fixed engine turns the case back into a normal one.
const DEVIATIONS = {
  // CommonMark example 540 matches the link label [ẞ] against [SS] through Unicode case
  // folding. markdown-it folds with toLowerCase().toUpperCase(); JScript's toUpperCase does not
  // apply SpecialCasing.txt, so 'ß' stays 'ß' instead of becoming 'SS'.
  'commonmark:540': { probe: 'sharp-s-uppercase', deviates: (value) => value !== 'SS' },
  'render:540': { probe: 'sharp-s-uppercase', deviates: (value) => value !== 'SS' },
  'reader:540': { probe: 'sharp-s-uppercase', deviates: (value) => value !== 'SS' },
  'reader-wide:540': { probe: 'sharp-s-uppercase', deviates: (value) => value !== 'SS' },
};

function buildCases() {
  const cases = [];
  for (const example of spec.tests) {
    for (const kind of ['commonmark', 'render', 'outline', 'tables', 'reader', 'reader-wide']) {
      cases.push([`${kind}:${example.number}`, kind, example.markdown]);
    }
  }
  for (const name of fs.readdirSync(path.join(ROOT, 'test/fixtures')).sort()) {
    const markdown = fs.readFileSync(path.join(ROOT, 'test/fixtures', name), 'utf8');
    for (const kind of ['render', 'outline', 'tables', 'reader', 'reader-wide'])
      cases.push([`${kind}:fixtures/${name}`, kind, markdown]);
  }
  // Reader session files: the current header, the header from before the rename, and others.
  const session =
    'source=C:\\docs\\メモ.md\r\ncharCode=4\r\nviewMode=0\r\ncursor=3,2\r\nreaderLine=2\r\nanchors=0:0,2:1\r\n';
  cases.push(['session:current', 'session', 'makuda reader session 1\r\n' + session]);
  cases.push(['session:before-rename', 'session', 'sakura-md reader session 1\r\n' + session]);
  cases.push(['session:unknown', 'session', 'hello\r\n' + session]);
  return cases.map(([id, kind, input]) => [id, kind, input, run(kind, input)]);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'makuda-jscript-'));
const resultFile = path.join(work, 'result.txt');
const cases = buildCases();
const bundle = await bundleForJScript({ input: path.join(ROOT, 'test/jscript/harness.js'), name: 'MAKUDA_TEST' });
const script = [
  bundle,
  `var CASES = ${es3Literal(cases)};`,
  `var RESULT_FILE = ${es3Literal(resultFile)};`,
  fs.readFileSync(path.join(ROOT, 'test/jscript/runner.js'), 'utf8'),
  options.host === 'sakura' ? 'Editor.WinClose();' : '',
].join('\n;\n');
const scriptFile = path.join(work, 'test.js');
fs.writeFileSync(scriptFile, script);

const lines =
  options.host === 'sakura'
    ? await runSakuraMacro(scriptFile, resultFile, { timeoutMs: 10 * 60 * 1000 })
    : runCscript(scriptFile, resultFile);

const results = new Map();
const probes = new Map();
let engine = '';
let time = '';
for (const line of lines) {
  const [id, status, detail = ''] = line.split('\t');
  if (id === 'ENGINE') engine = status;
  else if (id === 'TIME') time = status;
  else if (id === 'PROBE') probes.set(status, detail);
  else results.set(id, { status, detail });
}

const failures = [];
let deviations = 0;
for (const [id] of cases) {
  const result = results.get(id);
  const deviation = DEVIATIONS[id];
  const deviates = deviation ? deviation.deviates(probes.get(deviation.probe)) : false;
  if (!result) failures.push(`${id}: no result`);
  else if (deviates && result.status === 'FAIL') deviations++;
  else if (deviates) failures.push(`${id}: expected the documented ${deviation.probe} deviation, got ${result.status}`);
  else if (result.status !== 'PASS') failures.push(`${id}: ${result.status} ${result.detail.slice(0, 300)}`);
}

console.log(`${options.host}: ${engine}`);
console.log(
  `${cases.length - failures.length - deviations}/${cases.length} identical to Node, ${deviations} documented engine deviations, ${time} ms`,
);
if (!process.env.KEEP_WORK) fs.rmSync(work, { recursive: true, force: true });
if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}
