import MarkdownIt from 'markdown-it';
import frontMatter from './front-matter.js';
import tableSource from './table-source.js';

/**
 * The one Markdown parser configuration used by every feature, so that the outline, the table
 * formatter and the reader view always agree on what the document means.
 *
 * markdown-it's "default" preset is CommonMark plus the GFM table and strikethrough extensions.
 * Raw HTML is recognised (`html: true`) so that HTML blocks are not misread as Markdown. YAML
 * front matter at the start of the document is one `front_matter` block, which the outline and
 * the reader view skip (ADR 0005).
 *
 * @returns {MarkdownIt}
 */
export function createParser() {
  return new MarkdownIt('default', { html: true }).use(frontMatter).use(tableSource);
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
