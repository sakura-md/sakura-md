// File access through the Windows Script Host scripting runtime (Scripting.FileSystemObject):
// https://learn.microsoft.com/previous-versions/windows/internet-explorer/ie-developer/windows-scripting/hww8txat(v=vs.84)

const TEMPORARY_FOLDER = 2; // GetSpecialFolder: the TMP/TEMP folder
const FOR_READING = 1;
const UNICODE = -1; // TristateTrue: UTF-16 little endian with a byte order mark
const ASCII = 0; // TristateFalse

let fso = null;

function fileSystem() {
  if (fso === null) fso = new ActiveXObject('Scripting.FileSystemObject');
  return fso;
}

/** The user's temporary folder. */
export function tempFolder() {
  return fileSystem().GetSpecialFolder(TEMPORARY_FOLDER).Path;
}

export function joinPath(folder, name) {
  return fileSystem().BuildPath(folder, name);
}

/** File name with extension of a path. */
export function fileName(path) {
  return fileSystem().GetFileName(path);
}

/** Folder of a path. */
export function parentFolder(path) {
  return fileSystem().GetParentFolderName(path);
}

export function fileExists(path) {
  return fileSystem().FileExists(path);
}

/** Creates a folder and any missing parent folders. */
export function createFolders(path) {
  const fs = fileSystem();
  if (fs.FolderExists(path)) return;
  const parent = fs.GetParentFolderName(path);
  if (parent !== '' && parent !== path) createFolders(parent);
  fs.CreateFolder(path);
}

/** Writes text as UTF-16 with a byte order mark, replacing the file. */
export function writeText(path, text) {
  const file = fileSystem().CreateTextFile(path, true, true);
  try {
    file.Write(text);
  } finally {
    file.Close();
  }
}

/**
 * Runs a script of the plugin (a built handler, which is ASCII) in the global scope, with the
 * same Editor and Plugin objects as the calling script.
 */
export function runScriptFile(path) {
  const file = fileSystem().OpenTextFile(path, FOR_READING, false, ASCII);
  let source;
  try {
    source = file.ReadAll();
  } finally {
    file.Close();
  }
  new Function(source)();
}

/** Reads a file written by writeText. */
export function readText(path) {
  const file = fileSystem().OpenTextFile(path, FOR_READING, false, UNICODE);
  try {
    return file.AtEndOfStream ? '' : file.ReadAll();
  } finally {
    file.Close();
  }
}
