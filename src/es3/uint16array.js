// Read-only Uint16Array ponyfill for ECMAScript 3 engines (Windows JScript).
//
// Injected by @rollup/plugin-inject in place of the global `Uint16Array` identifier, so it
// never touches the global object. A spec-compliant typed array cannot be written in ES3:
// element writes must coerce through ToUint16, which needs accessors (ES5) or Proxy (ES2015).
// What can be provided exactly is construction plus indexed reads, which is everything the
// bundle needs (entities' decode tries are built once from char codes and then only read).
//
// Supported: new Uint16Array(length), new Uint16Array(arrayLike). Elements are converted with
// ToUint16 (x & 0xffff equals ToUint16 for every Number, including NaN and +-Infinity -> 0).
// Anything else (ArrayBuffer views, methods, writes after construction) is out of scope and
// throws instead of silently misbehaving.
export default function Uint16Array(source) {
  var out = [];
  var i;
  if (typeof source === 'number') {
    if (source < 0 || source % 1 !== 0) throw new RangeError('Invalid typed array length');
    for (i = 0; i < source; i++) out[i] = 0;
    return out;
  }
  if (source === null || typeof source !== 'object' || typeof source.length !== 'number') {
    throw new TypeError('Uint16Array ponyfill: only a length or an array-like is supported');
  }
  for (i = 0; i < source.length; i++) out[i] = source[i] & 0xffff;
  return out;
}
