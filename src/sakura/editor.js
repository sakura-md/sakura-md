// Thin wrappers over Sakura Editor's macro functions (Sakura help: "マクロ専用関数" and the
// macro reference). Everything that touches the editor goes through here, so the rest of the
// code is plain JavaScript that runs and is tested under Node as well.

/** Line ending of a line returned by GetLineStr, or '' for a last line without one. */
export function eolOf(lineWithEol) {
  const match = /\r\n$|\r$|\n$/.exec(lineWithEol);
  return match ? match[0] : '';
}

function stripEol(lineWithEol) {
  return lineWithEol.slice(0, lineWithEol.length - eolOf(lineWithEol).length);
}

/** Number of logical lines (GetLineCount does not count an empty last line after the final EOL). */
export function lineCount() {
  return Editor.GetLineCount(0);
}

/** Text of a 1-based logical line, without its line ending. */
export function lineText(line) {
  return stripEol(Editor.GetLineStr(line));
}

/** The whole document with lines joined by '\n' (markdown-it normalizes line endings anyway). */
export function documentText() {
  const count = lineCount();
  const lines = [];
  for (let line = 1; line <= count; line++) lines.push(lineText(line));
  return lines.join('\n');
}

/** 1-based logical line of the cursor (ExpandParameter "$y"). */
export function cursorLine() {
  return Number(Editor.ExpandParameter('$y'));
}

/** Display width of a string in the editor's current font, in half-width units. */
export function stringWidth(text) {
  return Editor.GetStrWidth(text);
}

/**
 * Replaces logical lines first..last (1-based, inclusive, first < last) with new lines as one
 * edit. The line ending of the last line is kept; lines are joined with the first line's line
 * ending, which exists because the first line is not the last.
 *
 * @param {number} first
 * @param {number} last
 * @param {string[]} lines
 */
export function replaceLines(first, last, lines) {
  const eol = eolOf(Editor.GetLineStr(first));
  Editor.MoveCursor(first, 1, 0);
  Editor.MoveCursor(last, lineText(last).length + 1, 1);
  Editor.InsText(lines.join(eol));
}

/** Moves the cursor to a 1-based logical line and column without selecting. */
export function moveCursor(line, column) {
  Editor.MoveCursor(line, column, 0);
}

/** Shows a message in the status bar, or in a message box if the status bar is hidden. */
export function statusMessage(text) {
  Editor.StatusMsg(text, 1);
}
