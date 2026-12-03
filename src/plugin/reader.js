// [Command] handler: switches the window between a Markdown document and its reader view.
//
// Sakura Editor has no way for a plugin to make another window reload a file without asking,
// so the reader view replaces the document in the same window (like the reading view toggle of
// note-taking apps) instead of following it in a second window. The command renders the
// document, writes the reader text to a temporary file, closes the document and opens the
// reader file in view mode. Run in the reader view, it reopens the document.
import { createParser, parse } from '../core/markdown.js';
import { mapLine, renderReader } from '../core/reader.js';
import {
  parseSession,
  pathKey,
  readerFileName,
  READER_EXTENSION,
  serializeSession,
  SESSION_FILE_NAME,
} from '../core/reader-session.js';
import {
  charCode,
  CHAR_CODE_UTF16LE,
  cursorColumn,
  cursorLine,
  documentPath,
  documentText,
  isModified,
  isViewMode,
  moveCursor,
  statusMessage,
  stringWidth,
  switchDocument,
} from '../sakura/editor.js';
import {
  createFolders,
  fileExists,
  fileName,
  joinPath,
  parentFolder,
  readText,
  tempFolder,
  writeText,
} from '../sakura/files.js';
import { message } from '../sakura/plugin.js';

// Indexes of the [String] entries in plugin.def.
const MSG_SAVE_FIRST = 4;

const READER_FOLDER = 'sakura-md';

function sessionFileOf(readerPath) {
  return joinPath(parentFolder(readerPath), SESSION_FILE_NAME);
}

function isReaderView(path) {
  const suffix = '.' + READER_EXTENSION;
  return (
    path.length > suffix.length &&
    path.slice(path.length - suffix.length).toLowerCase() === suffix &&
    fileExists(sessionFileOf(path))
  );
}

function openReaderView(source) {
  const rendered = renderReader(parse(createParser(), documentText()), stringWidth);
  const line = cursorLine();
  const readerLine = mapLine(rendered.anchors, line - 1, 'source') + 1;
  const folder = joinPath(joinPath(tempFolder(), READER_FOLDER), pathKey(source));
  createFolders(folder);
  const readerPath = joinPath(folder, readerFileName(fileName(source)));
  writeText(readerPath, rendered.lines.join('\r\n') + '\r\n');
  writeText(
    joinPath(folder, SESSION_FILE_NAME),
    serializeSession({
      source,
      charCode: charCode(),
      viewMode: isViewMode(),
      cursorLine: line,
      cursorColumn: cursorColumn(),
      readerLine,
      anchors: rendered.anchors,
    }),
  );
  switchDocument(readerPath, CHAR_CODE_UTF16LE, true);
  moveCursor(readerLine, 1);
}

function closeReaderView(readerPath) {
  const session = parseSession(readText(sessionFileOf(readerPath)));
  const line = cursorLine();
  switchDocument(session.source, session.charCode, session.viewMode);
  // Back where the cursor was if the reader view was not moved, otherwise at the block the
  // reader view was showing.
  if (line === session.readerLine) moveCursor(session.cursorLine, session.cursorColumn);
  else moveCursor(mapLine(session.anchors, line - 1, 'line') + 1, 1);
}

const path = documentPath();
if (isReaderView(path)) closeReaderView(path);
else if (path === '' || isModified()) statusMessage(message(MSG_SAVE_FIRST));
else openReaderView(path);
