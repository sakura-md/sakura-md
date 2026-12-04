// [Plug] SmartIndent handler: Sakura runs it after every character typed in a document whose
// type uses it as its smart indent. Only a line break has work to do, and then it runs
// list-continuation.js from the plugin folder.
//
// Sakura runs the handler in a new script engine for every character, and loading the Markdown
// parser takes about 100 ms there (mostly the polyfills and markdown-it's HTML entity table; the
// compilation itself takes a few ms). Keeping the parser out of this handler keeps typing fast;
// only Enter pays for it (ADR 0006).
import { joinPath, runScriptFile } from '../sakura/files.js';
import { pluginFolder, typedCharacter } from '../sakura/plugin.js';

/** Built from src/plugin/list-continuation.js (HANDLERS in scripts/lib/plugin-files.mjs). */
const LIST_CONTINUATION = 'list-continuation.js';

const character = typedCharacter();
if (character === '\r' || character === '\n') runScriptFile(joinPath(pluginFolder(), LIST_CONTINUATION));
