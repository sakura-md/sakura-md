// Runs a JScript file on Windows Script Host (cscript) or inside Sakura Editor (`sakura.exe -M`,
// which executes a macro file in a new editor window) and collects the UTF-16 result file the
// script writes. The script must write a final "END" line.
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { escapeNonAscii } from './ascii.mjs';

export const SAKURA_EXE = process.env.SAKURA_EXE ?? 'C:\\Program Files (x86)\\sakura\\sakura.exe';
export const TEST_PROFILE = 'sakura-md-test';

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
  // A dedicated profile (-PROF, Sakura 2.2+) gives the test its own settings and its own control
  // process (the process mutex name includes the profile), so tests start from default settings
  // and never touch the user's editor session, recent files or settings.
  const args = [`-PROF=${TEST_PROFILE}`, `-M=${macroFile}`];
  if (documentFile) args.push(documentFile);
  const child = spawn(SAKURA_EXE, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  let consoleText = '';
  child.stdout.on('data', (b) => (consoleText += b.toString('utf8')));
  child.stderr.on('data', (b) => (consoleText += b.toString('utf8')));
  const deadline = Date.now() + timeoutMs;
  let lines = null;
  while (Date.now() < deadline && !consoleText.trim()) {
    lines = readResult(resultFile);
    if (lines !== null) break;
    await sleep(300);
  }
  child.stdout.destroy();
  child.stderr.destroy();
  let error = null;
  if (consoleText.trim()) error = new Error(`Sakura reported: ${consoleText.trim()}`);
  else if (lines === null) error = new Error(`no result from Sakura within ${timeoutMs} ms`);
  else {
    // The macro ends with WinClose; wait until the editor process is gone so that it no longer
    // holds the document. If it stays, something (such as a save prompt) is blocking it.
    const closed = await Promise.race([exited.then(() => true), sleep(30000).then(() => false)]);
    if (!closed) error = new Error('Sakura did not close the window after the macro (is a dialog open?)');
  }
  if (error) {
    child.kill();
    throw error;
  }
  return lines;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
