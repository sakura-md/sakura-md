// [Plug] Outline handler: lists the Markdown headings in Sakura's outline window.
import { createParser, parse } from '../core/markdown.js';
import { extractHeadings } from '../core/outline.js';
import { documentText } from '../sakura/editor.js';

// SetListType(100): tree view (Sakura plugin help: "Outlineオブジェクト").
const TREE = 100;

Outline.SetTitle('Markdown');
Outline.SetListType(TREE);
const headings = extractHeadings(parse(createParser(), documentText()));
for (let i = 0; i < headings.length; i++) {
  const heading = headings[i];
  Outline.AddFuncInfo2(heading.line, 1, heading.text, heading.depth);
}
