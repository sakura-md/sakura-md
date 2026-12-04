/**
 * List continuation: the markup a new line gets when Enter is pressed in a Markdown list item or
 * block quote. The behavior follows `insertNewlineContinueMarkup` of CodeMirror's Markdown mode
 * (@codemirror/lang-markdown 6.5.0), which also works on a parsed syntax tree. The structure
 * comes from markdown-it, and the positions of the markup from `block-source.js` (ADR 0006).
 *
 * Sakura inserts the line break, with its automatic indentation, before the plugin runs. So this
 * works on the document after the line break: the cursor is on the new line, after any automatic
 * indentation, and the line above it is the one Enter was pressed on.
 *
 * - The line above is a paragraph line inside list items or block quotes: the new line gets the
 *   markup of those containers. Block quote markers and indentation are copied as written. A list
 *   item that starts on the line above gets the next marker (`-` stays `-`, `1.` becomes `2.`,
 *   a task box becomes `[ ]`). The markers of outer items on that line become spaces.
 * - The line above is an empty list item (only its marker, or its marker and a task box): Enter
 *   ends the item instead. The marker is removed and the line break is taken back. A nested item
 *   becomes the next item of the outer list, one level up.
 * - Nothing happens anywhere else: outside containers, in code blocks, HTML blocks, headings and
 *   tables, and on blank lines.
 *
 * Unlike CodeMirror, the numbers of the following ordered items are not changed, and a loose
 * list does not get a blank line before the new item.
 */

/** @typedef {import('markdown-it').Token} Token */

/**
 * A replacement of the text between two positions (0-based lines and columns) by `text`.
 *
 * @typedef {object} Edit
 * @property {number} fromLine
 * @property {number} fromColumn
 * @property {number} toLine
 * @property {number} toColumn
 * @property {string} text
 */

const CONTAINERS = { blockquote_open: true, list_item_open: true };
const LEAVES = {
  paragraph_open: true,
  heading_open: true,
  fence: true,
  code_block: true,
  html_block: true,
  table_open: true,
  hr: true,
};

function spaces(count) {
  let out = '';
  for (let i = 0; i < count; i++) out += ' ';
  return out;
}

function isBlank(text) {
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (c !== ' ' && c !== '\t') return false;
  }
  return true;
}

function commonPrefixLength(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a.charAt(i) === b.charAt(i)) i++;
  return i;
}

/** The marker as written: `-`, `*`, `+`, or the number and `.` or `)`. */
function markerText(item) {
  return item.info + item.markup;
}

/** The marker of the item after `item`: the same bullet, or the next number with its width. */
function nextMarker(item) {
  if (item.info === '') return item.markup;
  let number = String(Number(item.info) + 1);
  while (number.length < item.info.length) number = '0' + number;
  return number + item.markup;
}

/**
 * Whether paragraph text starts with a GFM task list item marker (`[ ]`, `[x]` or `[X]` followed
 * by whitespace or the end of the text).
 */
function startsWithTaskBox(text) {
  const box = text.slice(0, 3);
  const after = text.charAt(3);
  return (box === '[ ]' || box === '[x]' || box === '[X]') && (after === '' || after === ' ' || after === '\t');
}

/**
 * Reads positions in the document lines. Tokens hold source offsets into the lines joined with
 * "\n"; markdown-it keeps those offsets, because its normalization only rewrites "\r".
 */
function documentOf(tokens, lines) {
  const starts = [0];
  for (let i = 0; i < lines.length; i++) starts.push(starts[i] + lines[i].length + 1);
  return {
    tokens,
    lines,
    /** 0-based column of a source offset on a line. */
    column: (line, offset) => offset - starts[line],
  };
}

/**
 * The blocks that contain a line, from markdown-it's line maps: the containers (block quotes and
 * list items) from the outermost, and the leaf block, if the line is in one.
 */
function blocksAt(tokens, line) {
  const containers = [];
  let leaf = -1;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.map === null || line < token.map[0] || line >= token.map[1]) continue;
    if (CONTAINERS[token.type] === true) containers.push(i);
    else if (LEAVES[token.type] === true) leaf = i;
  }
  return { containers, leaf };
}

/** The first paragraph of a list item, if it starts on the item's first line; else -1. */
function firstParagraph(tokens, itemIndex) {
  const first = tokens[itemIndex + 1];
  return first.type === 'paragraph_open' && first.map[0] === tokens[itemIndex].map[0] ? itemIndex + 1 : -1;
}

/**
 * Markup that starts a new item after a list item: its next marker, the space after its marker
 * as written, and an unchecked task box if the item is a task.
 */
function newItemMarkup(doc, itemIndex) {
  const item = doc.tokens[itemIndex];
  const line = item.map[0];
  const markerEnd = doc.column(line, item.meta.markerStart) + markerText(item).length;
  const paragraphIndex = firstParagraph(doc.tokens, itemIndex);
  if (paragraphIndex === -1) return nextMarker(item) + ' ';
  const contentStart = doc.column(line, doc.tokens[paragraphIndex].meta.contentStarts[0]);
  const task = startsWithTaskBox(doc.tokens[paragraphIndex + 1].content) ? '[ ] ' : '';
  return nextMarker(item) + doc.lines[line].slice(markerEnd, contentStart) + task;
}

/** Whether a list item has nothing on its first line but its marker and maybe a task box. */
function isEmptyItem(doc, itemIndex, leafIndex) {
  if (leafIndex === -1) return true;
  if (leafIndex !== firstParagraph(doc.tokens, itemIndex)) return false;
  const content = doc.tokens[leafIndex + 1].content;
  return content.length === 3 && startsWithTaskBox(content);
}

/**
 * Ends an empty list item: replaces the item's marker, the line break and the new line's
 * indentation by the markup before the marker, or by the next item of the outer list.
 */
function endItem(doc, containers, above, line, column) {
  const item = doc.tokens[containers[containers.length - 1]];
  const text = doc.lines[above];
  let replacement = text.slice(0, doc.column(above, item.meta.markerStart));
  const parentIndex = containers.length > 1 ? containers[containers.length - 2] : -1;
  const parent = parentIndex === -1 ? null : doc.tokens[parentIndex];
  if (parent !== null && parent.type === 'list_item_open' && parent.map[0] < above) {
    const parentMarkerStart = doc.column(parent.map[0], parent.meta.markerStart);
    replacement = text.slice(0, parentMarkerStart) + newItemMarkup(doc, parentIndex);
  }
  const same = commonPrefixLength(text, replacement);
  return { fromLine: above, fromColumn: same, toLine: line, toColumn: column, text: replacement.slice(same) };
}

/**
 * The edit that list continuation makes after Enter, or null if it makes none.
 *
 * @param {Token[]} tokens block tokens of `lines` joined with "\n" (from `createBlockParser()`)
 * @param {string[]} lines the document lines after the line break was inserted
 * @param {number} line 0-based line of the cursor: the new line
 * @param {number} column 0-based column of the cursor: after the new line's automatic indentation
 * @returns {Edit | null}
 */
export function continuationEdit(tokens, lines, line, column) {
  const above = line - 1;
  if (above < 0 || above >= lines.length) return null;
  const doc = documentOf(tokens, lines);
  const current = line < lines.length ? lines[line] : '';
  const found = blocksAt(tokens, above);
  const containers = found.containers;
  if (containers.length === 0) return null;

  const innerIndex = containers[containers.length - 1];
  const inner = tokens[innerIndex];
  let markup;
  if (inner.type === 'list_item_open' && inner.map[0] === above && isEmptyItem(doc, innerIndex, found.leaf)) {
    // Enter right after the marker, before its space, splits the markup itself.
    if (lines[above].length <= doc.column(above, inner.meta.markerStart) + markerText(inner).length) return null;
    if (isBlank(current.slice(column))) return endItem(doc, containers, above, line, column);
    // The item had text after the cursor, which moved to the new line: it becomes the next item.
    markup = lines[above];
  } else {
    if (found.leaf === -1 || tokens[found.leaf].type !== 'paragraph_open') return null;
    const paragraph = tokens[found.leaf];
    markup = lines[above].slice(0, doc.column(above, paragraph.meta.contentStarts[above - paragraph.map[0]]));
  }

  for (let i = containers.length - 1; i >= 0; i--) {
    const item = tokens[containers[i]];
    if (item.type !== 'list_item_open' || item.map[0] !== above) continue;
    const start = doc.column(above, item.meta.markerStart);
    const replacement = containers[i] === innerIndex ? newItemMarkup(doc, innerIndex) : spaces(markerText(item).length);
    // The new item's markup replaces the marker and the space after it.
    const end = containers[i] === innerIndex ? markup.length : start + markerText(item).length;
    markup = markup.slice(0, start) + replacement + markup.slice(end);
  }

  const indentation = current.slice(0, column);
  if (markup === indentation) return null;
  const same = commonPrefixLength(indentation, markup);
  return { fromLine: line, fromColumn: same, toLine: line, toColumn: column, text: markup.slice(same) };
}
