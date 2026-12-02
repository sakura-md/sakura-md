import table from 'markdown-it/lib/rules_block/table.mjs';

/**
 * markdown-it plugin that keeps the source of every GFM table row.
 *
 * markdown-it's table tokens carry the trimmed cell text but not the text before the row
 * (blockquote markers, list indentation), which a formatter needs to write the table back.
 * This wraps markdown-it's own table rule through the public `ruler.at` API, so table
 * detection stays exactly markdown-it's, and records for each row:
 *
 * - `prefix`: the container prefix, e.g. `"> "` or `"  "` (from the real line start up to
 *   where markdown-it starts reading the row)
 * - `text`: the row as markdown-it reads it
 *
 * The rows are stored on the `table_open` token as `token.meta.rows`.
 *
 * @param {import('markdown-it').default} md
 */
export default function tableSource(md) {
  md.block.ruler.at(
    'table',
    function tableWithSource(state, startLine, endLine, silent) {
      const first = state.tokens.length;
      if (!table(state, startLine, endLine, silent)) return false;
      if (silent) return true;

      const rows = [];
      for (let line = startLine; line < state.line; line++) {
        const start = state.bMarks[line] + state.tShift[line];
        const lineStart = state.src.lastIndexOf('\n', start - 1) + 1;
        rows.push({
          line,
          prefix: state.src.slice(lineStart, start),
          text: state.src.slice(start, state.eMarks[line]),
        });
      }
      state.tokens[first].meta = { rows };
      return true;
    },
    // The same alternation markdown-it registers for its table rule (lib/parser_block.mjs).
    { alt: ['paragraph', 'reference'] },
  );
}
