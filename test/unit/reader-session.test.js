import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSession, pathKey, readerFileName, serializeSession } from '../../src/core/reader-session.js';

test('pathKey is 32-bit FNV-1a of the lower-cased path', () => {
  // Test vectors from the FNV reference (http://www.isthe.com/chongo/tech/comp/fnv/).
  assert.equal(pathKey(''), '811c9dc5');
  assert.equal(pathKey('a'), 'e40c292c');
  assert.equal(pathKey('foobar'), 'bf9cf968');
  assert.equal(pathKey(String.raw`C:\Docs\README.md`), pathKey(String.raw`c:\docs\readme.md`));
  assert.notEqual(pathKey(String.raw`C:\a\README.md`), pathKey(String.raw`C:\b\README.md`));
});

test('reader files are named after the document', () => {
  assert.equal(readerFileName('README.md'), 'README.md.mdreader');
});

test('a session survives a round trip', () => {
  const session = {
    source: String.raw`C:\Users\me\メモ=1.md`,
    charCode: 4,
    viewMode: false,
    cursorLine: 12,
    cursorColumn: 3,
    readerLine: 9,
    anchors: [
      { source: 0, line: 0 },
      { source: 11, line: 8 },
    ],
  };
  const text = serializeSession(session);
  assert.ok(!/[^\r]\n/.test(text), 'CRLF line endings');
  assert.deepEqual(parseSession(text), session);
  assert.deepEqual(parseSession(serializeSession({ ...session, viewMode: true, anchors: [] })), {
    ...session,
    viewMode: true,
    anchors: [],
  });
});

test('anything else is rejected', () => {
  assert.throws(() => parseSession('hello'), /not a sakura-md reader session/);
  assert.throws(() => parseSession('sakura-md reader session 1\r\ncharCode=4\r\n'), /without a source path/);
});
