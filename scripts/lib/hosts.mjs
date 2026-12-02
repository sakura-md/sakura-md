// Runs a JScript file on Windows Script Host (cscript) or inside Sakura Editor (`sakura.exe -M`,
// which executes a macro file in a new editor window) and collects the UTF-16 result file the
// script writes. The script must write a final "END" line.
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { escapeNonAscii } from './ascii.mjs';

export const SAKURA_EXE = process.env.SAKURA_EXE ?? 'C:\\Program Files (x86)\\sakura\\sakura.exe';

/** A JavaScript string literal that is valid ES3 and pure ASCII. */
export function es3Literal(value) {
  return escapeNonAscii(JSON.stringify(value));
}

function readResult(resultFile) {
  if (!fs.existsSync(resultFile)) return null;
  const text = fs.readFileSync(resultFile, 'utf16le').replace(/^\ufeff/, '');
  return /(^|\n)END\r?\n?$/.test(text) ? text.split(/\r?\n/).filter((line) => line !== '' && line !== 'END') : null;
}

/** Runs a script with cscript and returns the result lines. */
export function runCscript(scriptFile, resultFile) {
  fs.rmSync(resultFile, { force: true });
  const run = spawnSync('cscript', ['//nologo', scriptFile], { timeout: 10 * 60 * 1000 });
  // cscript exits with 0 even when the script throws; its error goes to the console in the
  // system code page.
  const consoleText = new TextDecoder('shift_jis').decode(Buffer.concat([run.stdout, run.stderr])).trim();
  const lines = readResult(resultFile);
  if (consoleText || lines === null) throw new Error(`cscript failed: ${consoleText || 'no result'}`);
  return lines;
}

/**
 * Runs a macro file in a new Sakura Editor window, optionally opening a document first, and
 * returns the result lines. Sakura reports macro errors as UTF-8 text on the console it was
 * started from.
 */
export async function runSakuraMacro(macroFile, resultFile, { documentFile, timeoutMs = 120000 } = {}) {
  fs.rmSync(resultFile, { force: true });
  const args = [`-M=${macroFile}`];
  if (documentFile) args.push(documentFile);
  const child = spawn(SAKURA_EXE, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let consoleText = '';
  child.stdout.on('data', (b) => (consoleText += b.toString('utf8')));
  child.stderr.on('data', (b) => (consoleText += b.toString('utf8')));
  const deadline = Date.now() + timeoutMs;
  let lines = null;
  while (Date.now() < deadline && !consoleText.trim()) {
    lines = readResult(resultFile);
    if (lines !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  child.stdout.destroy();
  child.stderr.destroy();
  child.unref();
  if (consoleText.trim()) throw new Error(`Sakura reported: ${consoleText.trim()}`);
  if (lines === null) throw new Error(`no result from Sakura within ${timeoutMs} ms`);
  return lines;
}
