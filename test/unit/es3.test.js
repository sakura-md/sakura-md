import { test } from 'node:test';
import assert from 'node:assert/strict';
import Uint16ArrayPonyfill from '../../src/es3/uint16array.js';
import { eolOf } from '../../src/sakura/editor.js';

test('Uint16Array ponyfill reads like a Uint16Array', () => {
  const source = [0, 1, 65535, 65536, -1, 1.9, NaN, Infinity, 'x'];
  assert.deepEqual(Uint16ArrayPonyfill(source), Array.from(new Uint16Array(source)));
  assert.deepEqual(Uint16ArrayPonyfill('ab'.split('').map((c) => c.charCodeAt(0))), [97, 98]);
  assert.deepEqual(Uint16ArrayPonyfill(3), [0, 0, 0]);
});

test('Uint16Array ponyfill rejects what it does not implement', () => {
  assert.throws(() => Uint16ArrayPonyfill(-1), RangeError);
  assert.throws(() => Uint16ArrayPonyfill(1.5), RangeError);
  assert.throws(() => Uint16ArrayPonyfill('text'), TypeError);
  assert.throws(() => Uint16ArrayPonyfill(undefined), TypeError);
});

test('eolOf tells the line ending GetLineStr returned', () => {
  assert.equal(eolOf('a\r\n'), '\r\n');
  assert.equal(eolOf('a\n'), '\n');
  assert.equal(eolOf('a\r'), '\r');
  assert.equal(eolOf('a'), '');
  assert.equal(eolOf(''), '');
});
