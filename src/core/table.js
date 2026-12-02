/**
 * GFM table formatter.
 *
 * Which lines form a table, and how a row splits into cells, is decided exactly as markdown-it
 * decides it (see table-source.js and splitRow below), so the formatter never disagrees with the
 * outline or the reader view. The output style is Prettier's Markdown table style, the de-facto
 * standard: `| cell |` with one space of padding, columns at least 3 wide, delimiter cells
 * `---` / `:--` / `--:` / `:-:` stretched to the column width, cell text left as written.
 *
 * Column widths come from a caller-supplied `width(text)` function. Inside Sakura Editor this
 * is the editor's own `GetStrWidth`, so the table lines up in the font the user actually sees.
 */

/** @typedef {'left' | 'right' | 'center' | ''} Align */
/** @typedef {{ line: number, prefix: string, text: string }} TableRow */

const MIN_COLUMN_WIDTH = 3;

/**
 * Finds the table that contains a source line.
 *
 * @param {Array<import('markdown-it').Token>} tokens block tokens from a parser that uses
 *   the table-source plugin
 * @param {number} line 0-based source line
 * @returns {TableRow[] | null}
 */
export function findTableAt(tokens, line) {
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === 'table_open' && token.map[0] <= line && line < token.map[1]) {
      return token.meta.rows;
    }
  }
  return null;
}

/**
 * Splits a table row into trimmed cell texts the way markdown-it 14 does
 * (lib/rules_block/table.mjs `escapedSplit` plus the leading/trailing pipe handling, MIT,
 * Copyright (c) 2014 Vitaly Puzrin, Alex Kocharin). Unlike markdown-it, `\|` is kept as written
 * because the formatter writes cells back, it does not render them.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function splitRow(text) {
  const str = text.trim();
  const cells = [];
  let start = 0;
  for (let pos = 0; pos < str.length; pos++) {
    if (str.charAt(pos) === '|' && (pos === 0 || str.charAt(pos - 1) !== '\\')) {
      cells.push(str.slice(start, pos));
      start = pos + 1;
    }
  }
  cells.push(str.slice(start));
  if (cells.length > 0 && cells[0] === '') cells.shift();
  if (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
  for (let i = 0; i < cells.length; i++) cells[i] = cells[i].trim();
  return cells;
}

/**
 * @param {string} cell a delimiter row cell such as `:--`
 * @returns {Align}
 */
function alignOf(cell) {
  const left = cell.charAt(0) === ':';
  const right = cell.charAt(cell.length - 1) === ':';
  if (left && right) return 'center';
  if (right) return 'right';
  if (left) return 'left';
  return '';
}

function repeat(char, count) {
  let out = '';
  for (let i = 0; i < count; i++) out += char;
  return out;
}

function pad(text, textWidth, columnWidth, align) {
  const space = columnWidth - textWidth;
  if (align === 'right') return repeat(' ', space) + text;
  if (align === 'center') {
    const left = Math.floor(space / 2);
    return repeat(' ', left) + text + repeat(' ', space - left);
  }
  return text + repeat(' ', space);
}

function delimiter(align, columnWidth) {
  if (align === 'center') return ':' + repeat('-', columnWidth - 2) + ':';
  if (align === 'right') return repeat('-', columnWidth - 1) + ':';
  if (align === 'left') return ':' + repeat('-', columnWidth - 1);
  return repeat('-', columnWidth);
}

/**
 * Formats the rows of one table.
 *
 * Like Prettier, rows keep their own number of cells: missing cells are not added and extra
 * cells (which GFM ignores when rendering) are kept, so formatting never drops text. A row with
 * no cells is written as one empty cell. Every row gets the header row's container prefix.
 *
 * @param {TableRow[]} rows header row, delimiter row, then body rows
 * @param {(text: string) => number} width display width of a string
 * @returns {string[]} the formatted lines, one per row
 */
export function formatTable(rows, width) {
  const cells = [];
  for (let r = 0; r < rows.length; r++) {
    const rowCells = splitRow(rows[r].text);
    cells.push(rowCells.length > 0 ? rowCells : ['']);
  }

  const aligns = [];
  for (let c = 0; c < cells[1].length; c++) aligns.push(alignOf(cells[1][c]));

  const widths = [];
  const cellWidths = [];
  for (let r = 0; r < cells.length; r++) {
    cellWidths.push([]);
    if (r === 1) continue;
    for (let c = 0; c < cells[r].length; c++) {
      const w = width(cells[r][c]);
      cellWidths[r].push(w);
      widths[c] = Math.max(widths[c] || MIN_COLUMN_WIDTH, w);
    }
  }

  const prefix = rows[0].prefix;
  const lines = [];
  for (let r = 0; r < cells.length; r++) {
    const parts = [];
    for (let c = 0; c < cells[r].length; c++) {
      parts.push(r === 1 ? delimiter(aligns[c], widths[c]) : pad(cells[r][c], cellWidths[r][c], widths[c], aligns[c]));
    }
    lines.push(prefix + '| ' + parts.join(' | ') + ' |');
  }
  return lines;
}
