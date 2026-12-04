// Runs a JScript file on Windows Script Host (cscript) or inside Sakura Editor (`sakura.exe -M`,
// which executes a macro file in a new editor window) and collects the UTF-16 result file the
// script writes. The script must write a final "END" line.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { escapeNonAscii } from './ascii.mjs';

export const SAKURA_EXE = process.env.SAKURA_EXE ?? 'C:\\Program Files (x86)\\sakura\\sakura.exe';
export const TEST_PROFILE = 'sakura-md-test';

/**
 * The folder that holds a profile's sakura.ini, as Sakura 2.4.3 decides it
 * (sakura_core/_main/CControlProcess.cpp, GetIniFileName and GetPrivateIniFileName). It is next
 * to sakura.exe, unless sakura.exe.ini, which the installer writes, sets MultiUser. Then it is
 * under a folder of the user, which Sakura takes at its default path (KF_FLAG_DEFAULT_PATH).
 *
 * @param {string} profile
 */
export function sakuraProfileFolder(profile) {
  const settings = new Map();
  const exeIni = `${SAKURA_EXE}.ini`;
  if (fs.existsSync(exeIni)) {
    // An ANSI file read with GetPrivateProfileInt and GetPrivateProfileString. Its keys and
    // the values used here are ASCII.
    let section = '';
    for (const line of fs.readFileSync(exeIni, 'latin1').split(/\r?\n/)) {
      const header = /^\[(.*)\]\s*$/.exec(line);
      if (header) section = header[1].toLowerCase();
      else if (section === 'settings' && /^\w+=/.test(line)) {
        settings.set(line.slice(0, line.indexOf('=')).toLowerCase(), line.slice(line.indexOf('=') + 1).trim());
      }
    }
  }
  if (!(parseInt(settings.get('multiuser') ?? '0', 10) > 0)) return path.join(path.dirname(SAKURA_EXE), profile);

  const home = process.env.USERPROFILE;
  const rootFolder = parseInt(settings.get('userrootfolder') ?? '0', 10);
  const subFolder = settings.get('usersubfolder') || 'sakura';
  if (/[^\x20-\x7e]/.test(subFolder))
    throw new Error(`UserSubFolder in ${exeIni} is not ASCII; set it to an ASCII name`);
  const root =
    {
      1: home, // FOLDERID_Profile
      2: path.join(home, 'Documents'), // FOLDERID_Documents
      3: path.join(home, 'Desktop'), // FOLDERID_Profile, then "Desktop"
    }[rootFolder] ?? path.join(home, 'AppData', 'Roaming'); // FOLDERID_RoamingAppData
  return path.join(root, subFolder, profile);
}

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
export async function runSakuraMacro(
  macroFile,
  resultFile,
  { documentFile, profile = TEST_PROFILE, timeoutMs = 120000 } = {},
) {
  fs.rmSync(resultFile, { force: true });
  // A dedicated profile (-PROF, Sakura 2.2+) gives the test its own settings and its own control
  // process (the process mutex name includes the profile), so tests start from default settings
  // and never touch the user's editor session, recent files or settings.
  const args = [`-PROF=${profile}`, `-M=${macroFile}`];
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

/** Number of running Sakura processes of a profile: editor windows and the control process. */
function profileProcessCount(profile) {
  // The control process gets the profile as -PROF="name" (scripts/lib/import-type.ps1 matches
  // the same command lines).
  const script = [
    `$p = '${profile.replace(/'/g, "''")}'`,
    '@(Get-CimInstance Win32_Process -Filter "Name=\'sakura.exe\'" | Where-Object {',
    '  $_.CommandLine -like "*-PROF=$p *" -or $_.CommandLine -like "*-PROF=`"$p`"*" }).Count',
  ].join('\n');
  const run = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    timeout: 60000,
  });
  if (run.status !== 0) throw new Error(`could not list Sakura processes: ${run.stderr}`);
  return Number(run.stdout.trim());
}

/**
 * Waits until no Sakura process of a profile runs. The control process writes the profile's
 * sakura.ini when it exits, after the last editor window has closed.
 */
export async function waitForProfileExit(profile, { timeoutMs = 30000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (profileProcessCount(profile) > 0) {
    if (Date.now() > deadline) throw new Error(`Sakura of the profile ${profile} did not exit`);
    await sleep(300);
  }
}

/**
 * Creates a profile with Sakura's default settings, as a first start of Sakura does, and returns
 * its folder. Any earlier folder of the profile is removed first.
 *
 * @param {string} profile
 * @param {string} workFolder a folder for the macro that closes the first window
 */
export async function createSakuraProfile(profile, workFolder) {
  const folder = sakuraProfileFolder(profile);
  fs.rmSync(folder, { recursive: true, force: true });
  const macroFile = path.join(workFolder, `${profile}.close.js`);
  fs.writeFileSync(macroFile, 'Editor.WinClose();\r\n');
  const child = spawn(SAKURA_EXE, [`-PROF=${profile}`, `-M=${macroFile}`], { stdio: 'ignore' });
  await new Promise((resolve) => child.once('exit', resolve));
  await waitForProfileExit(profile);
  if (!fs.existsSync(path.join(folder, 'sakura.ini'))) throw new Error(`Sakura did not write ${folder}\\sakura.ini`);
  return folder;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
