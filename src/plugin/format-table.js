// [Command] handler: formats the GFM table under the cursor.
import { createParser, parse } from '../core/markdown.js';
import { findTableAt, formatTable } from '../core/table.js';
import {
  cursorLine,
  documentText,
  lineText,
  moveCursor,
  replaceLines,
  statusMessage,
  stringWidth,
} from '../sakura/editor.js';
import { message } from '../sakura/plugin.js';

// Indexes of the [String] entries in plugin.def.
const MSG_NO_TABLE = 1;
const MSG_UNCHANGED = 2;
const MSG_FORMATTED = 3;

const cursor = cursorLine();
const rows = findTableAt(parse(createParser(), documentText()), cursor - 1);
if (rows === null) {
  statusMessage(message(MSG_NO_TABLE));
} else {
  const formatted = formatTable(rows, stringWidth);
  const first = rows[0].line + 1;
  const last = rows[rows.length - 1].line + 1;
  let changed = false;
  for (let i = 0; i < formatted.length; i++) {
    if (formatted[i] !== lineText(first + i)) changed = true;
  }
  if (changed) {
    replaceLines(first, last, formatted);
    // Put the cursor at the start of the first cell of the row it was on: after "prefix| ".
    moveCursor(cursor, rows[0].prefix.length + 3);
    statusMessage(message(MSG_FORMATTED));
  } else {
    statusMessage(message(MSG_UNCHANGED));
  }
}
