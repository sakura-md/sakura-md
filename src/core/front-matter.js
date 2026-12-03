const HYPHEN = 0x2d;
const DOT = 0x2e;

/**
 * markdown-it plugin that recognizes YAML front matter, so that its lines are not read as
 * Markdown (`title: x` followed by `---` would otherwise be a setext heading).
 *
 * Front matter is not part of CommonMark. The plugin uses Jekyll's definition, which Hugo,
 * Obsidian, Pandoc, glow and VS Code's preview share for YAML (ADR 0005):
 *
 * - the first line of the document is `---`
 * - a later line is `---` or `...`, which closes it
 * - both lines start at the first column and may end with spaces or tabs
 *
 * Without a closing line there is no front matter, and markdown-it reads the first line as a
 * thematic break as usual.
 *
 * The block becomes one `front_matter` token with the YAML text as its `content`. The outline
 * and the reader view skip it, and the HTML renderer renders it as nothing. (markdown-it's
 * `hidden` flag is not used: it is meant for tight-list paragraphs and makes the renderer put a
 * line break before the next block.)
 *
 * @param {import('markdown-it').default} md
 */
export default function frontMatter(md) {
  md.renderer.rules.front_matter = function renderFrontMatter() {
    return '';
  };
  md.block.ruler.before('table', 'front_matter', function frontMatterRule(state, startLine, endLine, silent) {
    // Only at the start of the document itself, not at the first line of a block quote.
    if (startLine !== 0 || state.parentType !== 'root' || !isDelimiter(state, 0, HYPHEN)) return false;

    let closing = 1;
    while (closing < endLine && !isDelimiter(state, closing, HYPHEN) && !isDelimiter(state, closing, DOT)) closing++;
    if (closing >= endLine) return false;
    if (silent) return true;

    const token = state.push('front_matter', '', 0);
    token.block = true;
    token.markup = '---';
    token.content = state.getLines(1, closing, 0, true);
    token.map = [0, closing + 1];
    state.line = closing + 1;
    return true;
  });
}

/** Whether a line is three `code` characters from its first column, then only spaces or tabs. */
function isDelimiter(state, line, code) {
  if (state.tShift[line] !== 0) return false;
  const start = state.bMarks[line];
  const end = state.skipSpacesBack(state.eMarks[line], start);
  return end - start === 3 && state.skipChars(start, code) === end;
}
