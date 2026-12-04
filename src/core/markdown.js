import MarkdownIt from 'markdown-it';
import blockSource from './block-source.js';
import tableSource from './table-source.js';

/**
 * The one Markdown parser configuration used by every feature, so that the outline, the table
 * formatter, the reader view and list continuation always agree on what the document means.
 *
 * markdown-it's "default" preset is CommonMark plus the GFM table and strikethrough extensions.
 * Raw HTML is recognised (`html: true`) so that HTML blocks are not misread as Markdown.
 *
 * @returns {MarkdownIt}
 */
export function createParser() {
  return new MarkdownIt('default', { html: true }).use(tableSource).use(blockSource);
}

/**
 * The same configuration without inline parsing, for a feature that needs only the block
 * structure and runs while the user types (list continuation). Inline tokens keep their source
 * text in `content` but have no children. Parsing takes about half the time.
 *
 * @returns {MarkdownIt}
 */
export function createBlockParser() {
  const parser = createParser();
  parser.core.ruler.enableOnly(['normalize', 'block']);
  return parser;
}

/**
 * Parses Markdown into markdown-it block tokens.
 *
 * @param {MarkdownIt} parser
 * @param {string} text
 */
export function parse(parser, text) {
  return parser.parse(text, {});
}
