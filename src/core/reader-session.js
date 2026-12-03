/**
 * What the reader view remembers about the document it was opened from, so that switching back
 * reopens the same file with the same character code, view mode and cursor position.
 *
 * The reader text and this session are written to a folder of their own under the user's
 * temporary folder, named after a hash of the source path, so documents with the same file
 * name in different folders do not share a reader file.
 */

/** @typedef {import('./reader.js').Anchor} Anchor */

/**
 * @typedef {object} ReaderSession
 * @property {string} source       full path of the Markdown document
 * @property {number} charCode     Sakura character code the document was open with
 * @property {boolean} viewMode    whether the document was open in view mode
 * @property {number} cursorLine   1-based logical line of the cursor in the document
 * @property {number} cursorColumn 1-based logical column of the cursor in the document
 * @property {number} readerLine   1-based line the reader view opened at
 * @property {Anchor[]} anchors    block starts, from renderReader
 */

/** Extension of reader files; the reader type setting is selected by it. */
export const READER_EXTENSION = 'mdreader';
export const SESSION_FILE_NAME = 'session.txt';
const FORMAT = 'makuda reader session 1';
// Header written before the plugin was renamed from sakura-md (0.1.x). A reader view opened
// with that version can still be switched back to its document.
const FORMAT_BEFORE_RENAME = 'sakura-md reader session 1';

/**
 * 32-bit FNV-1a hash of a Windows path (case-insensitive), as 8 hex digits.
 * http://www.isthe.com/chongo/tech/comp/fnv/
 *
 * @param {string} path
 */
export function pathKey(path) {
  const text = path.toLowerCase();
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    // hash * 16777619 (2^24 + 403) modulo 2^32, exact in double precision
    hash = ((hash << 24) + hash * 403) >>> 0;
  }
  let hex = hash.toString(16);
  while (hex.length < 8) hex = '0' + hex;
  return hex;
}

/** Name of the reader file for a document file name. */
export function readerFileName(sourceFileName) {
  return sourceFileName + '.' + READER_EXTENSION;
}

/**
 * @param {ReaderSession} session
 * @returns {string}
 */
export function serializeSession(session) {
  const anchors = [];
  for (let i = 0; i < session.anchors.length; i++) {
    anchors.push(session.anchors[i].source + ':' + session.anchors[i].line);
  }
  return [
    FORMAT,
    'source=' + session.source,
    'charCode=' + session.charCode,
    'viewMode=' + (session.viewMode ? 1 : 0),
    'cursor=' + session.cursorLine + ',' + session.cursorColumn,
    'readerLine=' + session.readerLine,
    'anchors=' + anchors.join(','),
    '',
  ].join('\r\n');
}

function integer(text) {
  if (!/^-?\d+$/.test(text)) throw new Error('not an integer: ' + text);
  return Number(text);
}

/**
 * @param {string} text
 * @returns {ReaderSession}
 */
export function parseSession(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== FORMAT && lines[0] !== FORMAT_BEFORE_RENAME) throw new Error('not a makuda reader session');
  const values = {};
  for (let i = 1; i < lines.length; i++) {
    const at = lines[i].indexOf('=');
    if (at > 0) values[lines[i].slice(0, at)] = lines[i].slice(at + 1);
  }
  const cursor = (values.cursor || '').split(',');
  const anchors = [];
  const pairs = values.anchors ? values.anchors.split(',') : [];
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i].split(':');
    anchors.push({ source: integer(pair[0]), line: integer(pair[1]) });
  }
  if (!values.source) throw new Error('reader session without a source path');
  return {
    source: values.source,
    charCode: integer(values.charCode),
    viewMode: values.viewMode === '1',
    cursorLine: integer(cursor[0]),
    cursorColumn: integer(cursor[1]),
    readerLine: integer(values.readerLine),
    anchors,
  };
}
