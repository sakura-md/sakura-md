import list from 'markdown-it/lib/rules_block/list.mjs';
import paragraph from 'markdown-it/lib/rules_block/paragraph.mjs';

/**
 * markdown-it plugin that records where list markers and paragraph lines start in the source.
 * List continuation needs these positions to write the markup of a new line (ADR 0006).
 *
 * markdown-it's tokens tell which list items and paragraphs a line belongs to, but not the
 * column where their markup starts or ends. This wraps markdown-it's own list and paragraph
 * rules through the public `ruler.at` API, as `table-source.js` does for tables, so the
 * structure stays exactly markdown-it's. It records source offsets:
 *
 * - `list_item_open`: `meta.markerStart`, where the item's marker starts
 * - `paragraph_open`: `meta.contentStarts`, where the text of each line starts after its
 *   container markup (block quote markers, list markers and indentation)
 *
 * @param {import('markdown-it').default} md
 */
export default function blockSource(md) {
  md.block.ruler.at(
    'list',
    function listWithSource(state, startLine, endLine, silent) {
      const first = state.tokens.length;
      if (!list(state, startLine, endLine, silent)) return false;
      if (silent) return true;

      const level = state.tokens[first].level + 1;
      for (let i = first + 1; i < state.tokens.length; i++) {
        const token = state.tokens[i];
        if (token.type !== 'list_item_open' || token.level !== level) continue;
        // The rule restores each item's first line after parsing the item, so the line's first
        // non-space character is the marker again.
        const line = token.map[0];
        token.meta = { markerStart: state.bMarks[line] + state.tShift[line] };
      }
      return true;
    },
    // The same alternation markdown-it registers for its list rule (lib/parser_block.mjs).
    { alt: ['paragraph', 'reference', 'blockquote'] },
  );

  md.block.ruler.at('paragraph', function paragraphWithSource(state, startLine, endLine) {
    const first = state.tokens.length;
    if (!paragraph(state, startLine, endLine)) return false;

    const contentStarts = [];
    for (let line = startLine; line < state.line; line++) contentStarts.push(state.bMarks[line] + state.tShift[line]);
    state.tokens[first].meta = { contentStarts };
    return true;
  });
}
