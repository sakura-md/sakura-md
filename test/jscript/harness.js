// Code under differential test. Node imports this module as is; scripts/test-jscript.mjs
// bundles it with the plugin toolchain and runs it on Windows JScript. Both must return the
// same string for every case, except for documented engine deviations.
import MarkdownIt from 'markdown-it';
import { createBlockParser, createParser, parse } from '../../src/core/markdown.js';
import { continuationEdit } from '../../src/core/list-continuation.js';
import { extractHeadings } from '../../src/core/outline.js';
import { formatTable } from '../../src/core/table.js';
import { renderReader } from '../../src/core/reader.js';

const commonmark = new MarkdownIt('commonmark');
const parser = createParser();
const blockParser = createBlockParser();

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

function tables(text) {
  const tokens = parse(parser, text);
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type === 'table_open') out.push(formatTable(tokens[i].meta.rows, width).join('\n'));
  }
  return out.join('\n\n');
}

// Presses Enter at the end of every line as Sakura does (a line break, then automatic
// indentation: the spaces and tabs that start the line) and lists the edits of list continuation.
function continuation(text) {
  const source = text.split('\n');
  const out = [];
  for (let i = 0; i < source.length; i++) {
    let indent = '';
    while (indent.length < source[i].length && ' \t'.indexOf(source[i].charAt(indent.length)) !== -1) {
      indent += source[i].charAt(indent.length);
    }
    const lines = source.slice(0, i + 1).concat([indent], source.slice(i + 1));
    // Sakura does not count an empty last line.
    if (lines[lines.length - 1] === '') lines.pop();
    const edit = continuationEdit(parse(blockParser, lines.join('\n')), lines, i + 1, indent.length);
    if (edit !== null) {
      const range = edit.fromLine + ':' + edit.fromColumn + '-' + edit.toLine + ':' + edit.toColumn;
      out.push(i + '\t' + range + '\t[' + edit.text + ']');
    }
  }
  return out.join('\n');
}

/**
 * @param {'commonmark' | 'render' | 'outline' | 'tables' | 'reader' | 'reader-wide' | 'continuation'} kind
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
  if (kind === 'continuation') return continuation(input);
  throw new Error('unknown kind ' + kind);
}
