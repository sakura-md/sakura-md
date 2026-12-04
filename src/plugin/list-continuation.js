// Run by smart-indent.js after Sakura has inserted a line break: continues the block quotes and
// list items of the line above the cursor on the new line, or ends an empty list item.
import { createBlockParser, parse } from '../core/markdown.js';
import { continuationEdit } from '../core/list-continuation.js';
import { cursorColumn, cursorLine, documentLines, replaceText } from '../sakura/editor.js';

const lines = documentLines();
const edit = continuationEdit(
  parse(createBlockParser(), lines.join('\n')),
  lines,
  cursorLine() - 1,
  cursorColumn() - 1,
);
if (edit !== null) replaceText(edit.fromLine + 1, edit.fromColumn + 1, edit.toLine + 1, edit.toColumn + 1, edit.text);
