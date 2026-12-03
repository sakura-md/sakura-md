// Code under differential test. Node imports this module as is; scripts/test-jscript.mjs
// bundles it with the plugin toolchain and runs it on Windows JScript. Both must return the
// same string for every case, except for documented engine deviations.
import MarkdownIt from 'markdown-it';
import { createParser, parse } from '../../src/core/markdown.js';
import { extractHeadings } from '../../src/core/outline.js';
import { formatTable } from '../../src/core/table.js';
import { renderReader } from '../../src/core/reader.js';
import { parseSession, serializeSession } from '../../src/core/reader-session.js';

const commonmark = new MarkdownIt('commonmark');
const parser = createParser();

// A fixed stand-in for the editor's character width: 2 for the main East Asian wide blocks,
// 1 otherwise. Both engines run this same function, so it only has to be deterministic.
function width(text) {
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    const wide =
      (c >= 0x1100 && c <= 0x115f) ||
      (c >= 0x2e80 && c <= 0xa4cf) ||
      (c >= 0xac00 && c <= 0xd7a3) ||
      (c >= 0xf900 && c <= 0xfaff) ||
      (c >= 0xfe30 && c <= 0xfe4f) ||
      (c >= 0xff00 && c <= 0xff60) ||
      (c >= 0xffe0 && c <= 0xffe6);
    total += wide ? 2 : 1;
  }
  return total;
}

// The same, but with "•" and box-drawing characters two columns wide, as in Japanese fonts.
function wideWidth(text) {
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    total += c === 0x2022 || (c >= 0x2500 && c <= 0x257f) ? 2 : width(text.charAt(i));
  }
  return total;
}

function reader(text, widthOf) {
  const rendered = renderReader(parse(parser, text), widthOf);
  const anchors = [];
  for (let i = 0; i < rendered.anchors.length; i++) {
    anchors.push(rendered.anchors[i].source + ':' + rendered.anchors[i].line);
  }
  return rendered.lines.join('\n') + '\n--\n' + anchors.join(' ');
}

function outline(text) {
  const headings = extractHeadings(parse(parser, text));
  const lines = [];
  for (let i = 0; i < headings.length; i++) {
    const h = headings[i];
    lines.push(h.line + '\t' + h.level + '\t' + h.depth + '\t' + h.text);
  }
  return lines.join('\n');
}

// A session file read back and written again, or the error that reading it raised.
function session(text) {
  try {
    return serializeSession(parseSession(text));
  } catch (e) {
    return 'error: ' + e.message;
  }
}

function tables(text) {
  const tokens = parse(parser, text);
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type === 'table_open') out.push(formatTable(tokens[i].meta.rows, width).join('\n'));
  }
  return out.join('\n\n');
}

/**
 * @param {'commonmark' | 'render' | 'outline' | 'tables' | 'reader' | 'reader-wide' | 'session'} kind
 * @param {string} input Markdown source
 * @returns {string}
 */
export function run(kind, input) {
  if (kind === 'commonmark') return commonmark.render(input);
  if (kind === 'render') return parser.render(input);
  if (kind === 'outline') return outline(input);
  if (kind === 'tables') return tables(input);
  if (kind === 'reader') return reader(input, width);
  if (kind === 'reader-wide') return reader(input, wideWidth);
  if (kind === 'session') return session(input);
  throw new Error('unknown kind ' + kind);
}
