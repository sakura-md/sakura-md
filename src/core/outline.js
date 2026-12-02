/**
 * @typedef {object} Heading
 * @property {number} line   1-based source line of the heading
 * @property {number} level  1..6 as written (`#` count or setext level)
 * @property {number} depth  0-based nesting depth for a tree view; a skipped level
 *                           (`#` followed by `###`) nests one step, not two
 * @property {string} text   heading text without Markdown markup
 */

/**
 * Collects the headings of a parsed document, including headings inside blockquotes and
 * lists, but not text that only looks like a heading (code blocks, `#tag`, ...), because the
 * decision is markdown-it's.
 *
 * @param {Array<import('markdown-it').Token>} tokens block tokens from `parse()`
 * @returns {Heading[]}
 */
export function extractHeadings(tokens) {
  const headings = [];
  const openLevels = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type !== 'heading_open') continue;
    const level = Number(token.tag.slice(1));
    while (openLevels.length > 0 && openLevels[openLevels.length - 1] >= level) openLevels.pop();
    headings.push({
      line: token.map[0] + 1,
      level,
      depth: openLevels.length,
      text: inlineText(tokens[i + 1].children),
    });
    openLevels.push(level);
  }
  return headings;
}

/**
 * Plain text of inline tokens: text and code spans as written (entities decoded), line breaks
 * as spaces, images as their alt text.
 *
 * @param {Array<import('markdown-it').Token>} children
 * @returns {string}
 */
export function inlineText(children) {
  let text = '';
  for (let i = 0; i < children.length; i++) {
    const token = children[i];
    if (token.type === 'text' || token.type === 'code_inline') text += token.content;
    else if (token.type === 'softbreak' || token.type === 'hardbreak') text += ' ';
    else if (token.type === 'image') text += inlineText(token.children);
  }
  return text;
}
