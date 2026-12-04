import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HANDLERS, PLUGIN_ID, pluginDef, pluginDefEnglish } from '../../scripts/lib/plugin-files.mjs';

const pkg = { version: '1.2.3', author: 'someone', url: 'https://example.com/sakura-md' };

function parseIni(text) {
  const sections = new Map();
  let current;
  for (const line of text.slice(1).split('\r\n')) {
    if (line === '') continue;
    const section = /^\[(.+)\]$/.exec(line);
    if (section) sections.set(section[1], (current = new Map()));
    else {
      const eq = line.indexOf('=');
      current.set(line.slice(0, eq), line.slice(eq + 1));
    }
  }
  return sections;
}

test('plugin.def is UTF-8 with BOM, CRLF, and has no spaces around "="', () => {
  const def = pluginDef(pkg);
  assert.equal(def.charCodeAt(0), 0xfeff);
  assert.ok(!/[^\r]\n/.test(def), 'CRLF only');
  for (const line of def.slice(1).split('\r\n')) {
    if (line.includes('=')) assert.match(line, /^[^ =]+=[^ ]/);
  }
});

test('plugin.def declares the handlers and the fixed Id', () => {
  const ini = parseIni(pluginDef(pkg));
  assert.equal(ini.get('Plugin').get('Id'), PLUGIN_ID);
  assert.match(PLUGIN_ID, /^[0-9A-Za-z{}._-]{1,63}$/, 'Id characters allowed by the plugin help');
  assert.equal(ini.get('Plugin').get('Type'), 'wsh');
  assert.equal(ini.get('Plugin').get('Version'), '1.2.3');
  assert.equal(ini.get('Plug').get('Outline'), 'outline.js');
  assert.equal(ini.get('Plug').get('SmartIndent'), 'smart-indent.js');
  assert.equal(ini.get('Command').get('C[1]'), 'format-table.js');
  assert.equal(ini.get('Command').get('C[2]'), 'reader.js');
  assert.equal(ini.get('Wsh').get('UseCache'), '1');
});

test('every handler named in plugin.def is built', () => {
  const ini = parseIni(pluginDef(pkg));
  const named = [];
  for (const [key, value] of ini.get('Plug')) if (!key.endsWith('.Label')) named.push(value);
  for (const [key, value] of ini.get('Command')) if (/^C\[\d+\]$/.test(key)) named.push(value);
  const handlers = HANDLERS.filter((handler) => handler.runBy === undefined);
  assert.deepEqual(named.sort(), handlers.map((handler) => handler.file).sort());
});

test('every script a handler runs is built, and the handler names it', () => {
  const scripts = HANDLERS.filter((handler) => handler.runBy !== undefined);
  assert.ok(scripts.length > 0);
  for (const script of scripts) {
    const handler = HANDLERS.find((h) => h.file === script.runBy);
    assert.ok(handler, `${script.runBy} is built`);
    const source = fs.readFileSync(new URL(`../../${handler.entry}`, import.meta.url), 'utf8');
    assert.ok(source.includes(`'${script.file}'`), `${handler.entry} names ${script.file}`);
  }
});

test('the English definition localizes the same labels and strings', () => {
  const ja = parseIni(pluginDef(pkg));
  const en = parseIni(pluginDefEnglish(pkg));
  assert.deepEqual([...en.get('String').keys()], [...ja.get('String').keys()]);
  assert.deepEqual(
    [...en.get('Plug').keys()],
    [...ja.get('Plug').keys()].filter((key) => key.endsWith('.Label')),
  );
  assert.deepEqual(
    [...en.get('Command').keys()],
    [...ja.get('Command').keys()].filter((key) => key.endsWith('.Label')),
  );
  assert.ok(!en.get('Plugin').has('Id'), 'Id is not localizable');
});

test('a version Sakura cannot read is rejected', () => {
  assert.throws(() => pluginDef({ ...pkg, version: '1.0.0-beta.1' }), /not a Sakura plugin version/);
  assert.throws(() => pluginDef({ ...pkg, version: '1.2.3.4.5' }), /not a Sakura plugin version/);
});
