// Builds the plugin folder dist/sakura-md/ and the installable dist/sakura-md-<version>.zip
// (the layout Sakura's "ZIPプラグインを導入" expects: one top-level folder holding plugin.def).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import yazl from 'yazl';
import { bundleForJScript } from './lib/jscript-bundle.mjs';
import { HANDLERS, PLUGIN_FOLDER, pluginDef, pluginDefEnglish } from './lib/plugin-files.mjs';
import { readerTypeIni } from './lib/reader-type.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(DIST, PLUGIN_FOLDER);

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const meta = {
  version: pkg.version,
  author: pkg.author,
  url: pkg.repository.url.replace(/^git\+/, '').replace(/\.git$/, ''),
};

/** Text files for Windows tools: UTF-8 with BOM and CRLF. */
function windowsText(text) {
  const bom = String.fromCharCode(0xfeff);
  return bom + (text.startsWith(bom) ? text.slice(1) : text).replace(/\r?\n/g, '\r\n');
}

function banner(handler) {
  return [
    `// sakura-md ${meta.version} - ${handler.file}`,
    `// Generated from ${meta.url}/blob/v${meta.version}/${handler.entry} by scripts/build.mjs. Do not edit.`,
    '// MIT License. Bundled third-party code and its licenses: THIRD_PARTY_NOTICES.txt',
    '',
  ].join('\n');
}

function thirdPartyNotices(dependencies) {
  const sorted = [...dependencies.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  );
  const parts = [`sakura-md ${meta.version} bundles the following third-party software.\n`];
  for (const dep of sorted) {
    if (!dep.licenseText) throw new Error(`${dep.name}@${dep.version} has no license text`);
    parts.push(
      [
        '='.repeat(72),
        `${dep.name} ${dep.version}`,
        `License: ${dep.license}`,
        dep.repository?.url ? `Source: ${dep.repository.url}` : null,
        '',
        dep.licenseText.trim(),
        dep.noticeText ? `\n${dep.noticeText.trim()}` : null,
        '',
      ]
        .filter((line) => line !== null)
        .join('\n'),
    );
  }
  return parts.join('\n');
}

/** Seconds since the epoch for zip entry times: SOURCE_DATE_EPOCH, else the HEAD commit time. */
function sourceDateEpoch() {
  if (process.env.SOURCE_DATE_EPOCH) return Number(process.env.SOURCE_DATE_EPOCH);
  return Number(execFileSync('git', ['log', '-1', '--format=%ct'], { cwd: ROOT, encoding: 'utf8' }).trim());
}

async function writeZip(zipFile, folder) {
  const mtime = new Date(sourceDateEpoch() * 1000);
  const zip = new yazl.ZipFile();
  const files = fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  const names = files
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
  for (const name of names) {
    zip.addFile(path.join(folder, name), `${PLUGIN_FOLDER}/${name}`, { mtime, mode: 0o100644 });
  }
  zip.end();
  await new Promise((resolve, reject) => {
    zip.outputStream.pipe(fs.createWriteStream(zipFile)).on('close', resolve).on('error', reject);
  });
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'local'), { recursive: true });

const dependencies = new Map();
for (const handler of HANDLERS) {
  const code = await bundleForJScript({
    input: path.join(ROOT, handler.entry),
    onDependencies: (list) => {
      for (const dep of list) dependencies.set(`${dep.name}@${dep.version}`, dep);
    },
  });
  fs.writeFileSync(path.join(OUT, handler.file), banner(handler) + code);
  console.log(`${handler.file}: ${(code.length / 1024).toFixed(0)} KB`);
}
fs.rmSync(path.join(DIST, '.licenses.tmp'), { force: true });

fs.writeFileSync(path.join(OUT, 'plugin.def'), pluginDef(meta));
fs.writeFileSync(path.join(OUT, 'local', 'plugin_en_US.def'), pluginDefEnglish(meta));
fs.writeFileSync(path.join(OUT, 'reader-type.ini'), readerTypeIni('ja'));
fs.writeFileSync(path.join(OUT, 'reader-type.en.ini'), readerTypeIni('en'));
fs.writeFileSync(
  path.join(OUT, 'ReadMe.txt'),
  windowsText(fs.readFileSync(path.join(ROOT, 'plugin', 'ReadMe.txt'), 'utf8')),
);
fs.writeFileSync(path.join(OUT, 'LICENSE.txt'), windowsText(fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8')));
fs.writeFileSync(path.join(OUT, 'THIRD_PARTY_NOTICES.txt'), windowsText(thirdPartyNotices(dependencies)));

const zipFile = path.join(DIST, `${PLUGIN_FOLDER}-${meta.version}.zip`);
await writeZip(zipFile, OUT);
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(zipFile)).digest('hex');
console.log(`${path.relative(ROOT, zipFile)}: ${sha256}`);
console.log(`third-party packages: ${dependencies.size}`);
