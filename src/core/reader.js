/**
 * Reader view: renders a parsed Markdown document as plain text that reads well in an editor
 * that can only color text, the way terminal Markdown viewers do. The conventions follow
 * glamour (the renderer of glow, https://github.com/charmbracelet/glamour), notably its "notty"
 * and "dark" styles:
 *
 * - headings keep their `#` prefix; emphasis, strong, strikethrough and code spans keep
 *   `*`, `**`, `~~` and backticks, so the editor's regex coloring can style them
 * - bullets become `•`, block quotes get a `│ ` gutter, links show their text and then the URL,
 *   images show `Image: alt → url`
 * - tables are drawn with box-drawing lines
 * - YAML front matter is left out, as glow removes it before rendering
 *
 * Code blocks get a `┃ ` gutter (glamour indents them and relies on a background color, which
 * needs a marker for line-based coloring). Line breaks inside a paragraph are kept, which the
 * CommonMark spec allows for soft breaks and which keeps Japanese text free of stray spaces.
 *
 * Widths come from a caller-supplied `width(text)` function (the editor's GetStrWidth in
 * Sakura), because box-drawing characters and `•` are one or two columns wide depending on the
 * font.
 */

/** @typedef {import('markdown-it').Token} Token */
/** @typedef {(text: string) => number} WidthFn */
/** @typedef {{ source: number, line: number }} Anchor  0-based source line → 0-based reader line */
/** @typedef {{ lines: string[], anchors: Anchor[] }} Rendered */

export const BULLET = '• ';
export const QUOTE_GUTTER = '│ ';
export const CODE_GUTTER = '┃ ';
const BOX_HORIZONTAL = '─';
const BOX_VERTICAL = '│';
const BOX_CROSS = '┼';
const RULE_COLUMNS = 40;

function repeat(text, count) {
  let out = '';
  for (let i = 0; i < count; i++) out += text;
  return out;
}

function trimRight(text) {
  return text.replace(/[ \t]+$/, '');
}

/**
 * Groups a flat token stream into nodes: an opening token with the nodes up to its closing
 * token, or a single token.
 *
 * @param {Token[]} tokens
 * @returns {Array<{ token: Token, children: Array<object> }>}
 */
function buildTree(tokens) {
  const root = { token: null, children: [] };
  const stack = [root];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.nesting === -1) {
      stack.pop();
      continue;
    }
    const node = { token, children: [] };
    stack[stack.length - 1].children.push(node);
    if (token.nesting === 1) stack.push(node);
  }
  return root.children;
}

/**
 * Inline content as reader text.
 *
 * @param {Token[]} children inline tokens
 * @param {string} lineBreak what soft and hard line breaks become
 * @returns {string}
 */
export function renderInline(children, lineBreak) {
  let out = '';
  const links = [];
  for (let i = 0; i < children.length; i++) {
    const token = children[i];
    switch (token.type) {
      case 'text':
      case 'html_inline':
        out += token.content;
        break;
      case 'code_inline':
        out += token.markup + token.content + token.markup;
        break;
      case 'softbreak':
      case 'hardbreak':
        out += lineBreak;
        break;
      case 'em_open':
      case 'em_close':
        out += '*';
        break;
      case 'strong_open':
      case 'strong_close':
        out += '**';
        break;
      case 's_open':
      case 's_close':
        out += '~~';
        break;
      case 'link_open':
        links.push({ href: token.attrGet('href') || '', start: out.length });
        break;
      case 'link_close': {
        const link = links.pop();
        const text = out.slice(link.start);
        if (link.href !== '' && link.href !== text && link.href !== 'mailto:' + text) {
          out += (text === '' ? '' : ' ') + link.href;
        }
        break;
      }
      case 'image':
        out += 'Image: ' + renderInline(token.children, ' ') + ' → ' + (token.attrGet('src') || '');
        break;
      default:
        break;
    }
  }
  return out;
}

function splitLines(text) {
  return text.split('\n');
}

/** Lines of a code block's content, without the final line ending. */
function codeLines(content) {
  const text = content.charAt(content.length - 1) === '\n' ? content.slice(0, -1) : content;
  return splitLines(text);
}

function prefixLines(lines, first, rest, blank) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === '') out.push(blank);
    else out.push((i === 0 ? first : rest) + lines[i]);
  }
  return out;
}

function alignOf(token) {
  const style = token.attrGet('style') || '';
  const match = /text-align:(left|right|center)/.exec(style);
  return match ? match[1] : '';
}

function padCell(text, textWidth, columnWidth, align) {
  const space = columnWidth - textWidth;
  if (align === 'right') return repeat(' ', space) + text;
  if (align === 'center') {
    const left = Math.floor(space / 2);
    return repeat(' ', left) + text + repeat(' ', space - left);
  }
  return text + repeat(' ', space);
}

/**
 * Draws a table with box-drawing lines and no outer border:
 *
 *     name   │ value
 *    ────────┼──────
 *     apple  │     5
 *
 * Padding and column widths are multiples of the width of `─`, so the separator line meets
 * the column lines exactly whether the font draws box-drawing characters one or two columns
 * wide.
 */
function renderTable(node, width) {
  const rows = [];
  const aligns = [];
  for (let s = 0; s < node.children.length; s++) {
    const section = node.children[s];
    for (let r = 0; r < section.children.length; r++) {
      const cells = [];
      const tr = section.children[r];
      for (let c = 0; c < tr.children.length; c++) {
        const cell = tr.children[c];
        if (rows.length === 0) aligns.push(alignOf(cell.token));
        const inline = cell.children.length > 0 ? cell.children[0].token.children : [];
        cells.push(renderInline(inline, ' '));
      }
      rows.push(cells);
    }
  }

  const unit = Math.max(1, width(BOX_HORIZONTAL));
  const cross = width(BOX_CROSS) === width(BOX_VERTICAL) ? BOX_CROSS : BOX_VERTICAL;
  const pad = repeat(' ', unit);
  const widths = [];
  const cellWidths = [];
  for (let r = 0; r < rows.length; r++) {
    cellWidths.push([]);
    for (let c = 0; c < rows[r].length; c++) {
      const w = width(rows[r][c]);
      cellWidths[r].push(w);
      widths[c] = Math.max(widths[c] || unit, w);
    }
  }
  for (let c = 0; c < widths.length; c++) widths[c] = Math.ceil(widths[c] / unit) * unit;

  const lines = [];
  for (let r = 0; r < rows.length; r++) {
    const parts = [];
    for (let c = 0; c < rows[r].length; c++) parts.push(padCell(rows[r][c], cellWidths[r][c], widths[c], aligns[c]));
    lines.push(trimRight(pad + parts.join(pad + BOX_VERTICAL + pad)));
    if (r === 0) {
      const rules = [];
      for (let c = 0; c < widths.length; c++) rules.push(repeat(BOX_HORIZONTAL, widths[c] / unit));
      lines.push(BOX_HORIZONTAL + rules.join(BOX_HORIZONTAL + cross + BOX_HORIZONTAL) + BOX_HORIZONTAL);
    }
  }
  return lines;
}

/**
 * Whether a list is loose (CommonMark: its items are separated by blank lines). markdown-it
 * marks the paragraphs of tight lists as hidden.
 */
function isLooseList(node) {
  for (let i = 0; i < node.children.length; i++) {
    const item = node.children[i];
    for (let j = 0; j < item.children.length; j++) {
      const child = item.children[j].token;
      if (child.type === 'paragraph_open') return !child.hidden;
    }
  }
  return true;
}

/**
 * Renders sibling block nodes, separated by a blank line unless `tight`.
 *
 * @returns {Rendered}
 */
function renderBlocks(nodes, width, tight) {
  const lines = [];
  const anchors = [];
  for (let i = 0; i < nodes.length; i++) {
    const block = renderBlock(nodes[i], width);
    if (block.lines.length === 0) continue;
    if (lines.length > 0 && !tight) lines.push('');
    const offset = lines.length;
    for (let a = 0; a < block.anchors.length; a++) {
      anchors.push({ source: block.anchors[a].source, line: block.anchors[a].line + offset });
    }
    for (let l = 0; l < block.lines.length; l++) lines.push(block.lines[l]);
  }
  return { lines, anchors };
}

function renderList(node, width) {
  const ordered = node.token.type === 'ordered_list_open';
  let number = ordered ? Number(node.token.attrGet('start') || 1) : 0;
  const loose = isLooseList(node);
  const lines = [];
  const anchors = [];
  for (let i = 0; i < node.children.length; i++) {
    const item = node.children[i];
    const marker = ordered ? number + '. ' : BULLET;
    number++;
    const content = renderBlocks(item.children, width, !loose);
    const body = content.lines.length > 0 ? content.lines : [''];
    const itemLines = prefixLines(body, marker, repeat(' ', width(marker)), '');
    if (body[0] === '') itemLines[0] = trimRight(marker);
    if (lines.length > 0 && loose) lines.push('');
    const offset = lines.length;
    anchors.push({ source: item.token.map[0], line: offset });
    for (let a = 0; a < content.anchors.length; a++) {
      anchors.push({ source: content.anchors[a].source, line: content.anchors[a].line + offset });
    }
    for (let l = 0; l < itemLines.length; l++) lines.push(itemLines[l]);
  }
  return { lines, anchors };
}

/** @returns {Rendered} */
function renderBlock(node, width) {
  const token = node.token;
  let lines;
  switch (token.type) {
    case 'heading_open':
      lines = [repeat('#', Number(token.tag.slice(1))) + ' ' + renderInline(node.children[0].token.children, ' ')];
      break;
    case 'paragraph_open':
      lines = splitLines(renderInline(node.children[0].token.children, '\n'));
      break;
    case 'blockquote_open': {
      const inner = renderBlocks(node.children, width, false);
      const blank = trimRight(QUOTE_GUTTER);
      const quoted = prefixLines(inner.lines.length > 0 ? inner.lines : [''], QUOTE_GUTTER, QUOTE_GUTTER, blank);
      return { lines: quoted, anchors: [{ source: token.map[0], line: 0 }].concat(inner.anchors) };
    }
    case 'bullet_list_open':
    case 'ordered_list_open': {
      const list = renderList(node, width);
      return { lines: list.lines, anchors: [{ source: token.map[0], line: 0 }].concat(list.anchors) };
    }
    case 'fence':
    case 'code_block':
      lines = prefixLines(codeLines(token.content), CODE_GUTTER, CODE_GUTTER, trimRight(CODE_GUTTER));
      break;
    case 'hr':
      lines = [repeat(BOX_HORIZONTAL, Math.floor(RULE_COLUMNS / Math.max(1, width(BOX_HORIZONTAL))))];
      break;
    case 'html_block':
      lines = codeLines(token.content);
      break;
    case 'table_open':
      lines = renderTable(node, width);
      break;
    case 'front_matter':
    default:
      return { lines: [], anchors: [] };
  }
  return { lines, anchors: token.map ? [{ source: token.map[0], line: 0 }] : [] };
}

/**
 * Renders a parsed document for the reader view.
 *
 * @param {Token[]} tokens block tokens from `parse()`
 * @param {WidthFn} width display width of a string
 * @returns {Rendered} the reader lines, and where each source block starts in them
 */
export function renderReader(tokens, width) {
  return renderBlocks(buildTree(tokens), width, false);
}

/**
 * Maps a 0-based line between the source and the reader view: the start of the last block that
 * begins at or before the line.
 *
 * @param {Anchor[]} anchors
 * @param {number} line 0-based line on the `from` side
 * @param {'source' | 'line'} from which side `line` is on
 * @returns {number} 0-based line on the other side
 */
export function mapLine(anchors, line, from) {
  const to = from === 'source' ? 'line' : 'source';
  let best = null;
  for (let i = 0; i < anchors.length; i++) {
    const anchor = anchors[i];
    if (anchor[from] <= line && (best === null || anchor[from] >= best[from])) best = anchor;
  }
  return best === null ? 0 : best[to];
}
