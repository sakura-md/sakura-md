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

/** The lines of the document without their line endings. */
export function documentLines() {
  const count = lineCount();
  const lines = [];
  for (let line = 1; line <= count; line++) lines.push(lineText(line));
  return lines;
}

/** The whole document with lines joined by '\n' (markdown-it normalizes line endings anyway). */
export function documentText() {
  return documentLines().join('\n');
}

/** 1-based logical line of the cursor (ExpandParameter "$y"). */
export function cursorLine() {
  return Number(Editor.ExpandParameter('$y'));
}

/** 1-based logical column of the cursor (ExpandParameter "$x"). */
export function cursorColumn() {
  return Number(Editor.ExpandParameter('$x'));
}

/** Full path of the document, or '' for an untitled document. */
export function documentPath() {
  return Editor.GetFilename();
}

/** Whether the document has unsaved changes (the "$U" condition of ExpandParameter). */
export function isModified() {
  return Editor.ExpandParameter('${U?1$:0$}') === '1';
}

/** Whether the window is in view mode (the "$R" condition of ExpandParameter). */
export function isViewMode() {
  return Editor.ExpandParameter('${R?1$:0$:0$}') === '1';
}

/** Character code the document is open with (Sakura's ECodeType number). */
export function charCode() {
  return Editor.GetCharCode();
}

/** Character code number for UTF-16 little endian (Sakura's CODE_UNICODE). */
export const CHAR_CODE_UTF16LE = 3;

/**
 * Replaces the document in this window by a file: closes the document (it must be unmodified,
 * or Sakura asks whether to save it) and opens the file in the same window, as
 * "閉じて(無題)" followed by "開く".
 *
 * @param {string} path
 * @param {number} code Sakura character code number
 * @param {boolean} viewMode open in view mode (read-only)
 */
export function switchDocument(path, code, viewMode) {
  Editor.FileClose();
  Editor.FileOpen(path, code, viewMode ? 1 : 0);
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

/**
 * Replaces the text between two 1-based logical positions with `text` as one edit, which can
 * span a line break, and leaves the cursor after the new text.
 */
export function replaceText(fromLine, fromColumn, toLine, toColumn, text) {
  Editor.MoveCursor(fromLine, fromColumn, 0);
  Editor.MoveCursor(toLine, toColumn, 1);
  // InsText replaces the selection; with nothing to insert, Delete removes it.
  if (text !== '') Editor.InsText(text);
  else if (fromLine !== toLine || fromColumn !== toColumn) Editor.Delete();
}

/** Moves the cursor to a 1-based logical line and column without selecting. */
export function moveCursor(line, column) {
  Editor.MoveCursor(line, column, 0);
}

/** Shows a message in the status bar, or in a message box if the status bar is hidden. */
export function statusMessage(text) {
  Editor.StatusMsg(text, 1);
}
