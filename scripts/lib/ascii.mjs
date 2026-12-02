// ASCII helpers for generated JScript sources. Sakura reads script files without a BOM in the
// system code page, so generated code stays 7-bit ASCII.

// eslint-disable-next-line no-control-regex -- the ASCII range is the point of this pattern
const NON_ASCII = /[^\x00-\x7f]/g;

/** True if the text contains a character outside 7-bit ASCII. */
export function hasNonAscii(text) {
  NON_ASCII.lastIndex = 0;
  return NON_ASCII.test(text);
}

/** Replaces every non-ASCII UTF-16 code unit with a \uXXXX escape (valid in strings and regexps). */
export function escapeNonAscii(text) {
  return text.replace(NON_ASCII, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}
