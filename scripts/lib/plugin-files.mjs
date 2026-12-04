// plugin.def and its localization, as specified in Sakura Editor's plugin help
// ("プラグイン定義ファイル等"): INI format, Shift_JIS or UTF-8 with BOM, no spaces around "=",
// local/plugin_<lang>.def overrides labels and strings, ja_JP is the default language.

/**
 * Never change: Sakura keys the user's plugin settings (enabled state, outline method of a
 * file type, key bindings to plugin commands) to this identifier. A GUID is the first form the
 * plugin help suggests for a world-unique Id, and it does not depend on who hosts the repo.
 */
export const PLUGIN_ID = '{C1A56AE0-06AC-43FA-8D57-2855B8FFBEBD}';

/** Folder name under Sakura's plugins folder, and the name of the plugin's option file. */
export const PLUGIN_FOLDER = 'sakura-md';

/**
 * Scripts built into the plugin folder: the [Plug] and [Command] handlers, and scripts a handler
 * runs (`runBy`), each from an entry module under src/plugin.
 */
export const HANDLERS = [
  { file: 'outline.js', entry: 'src/plugin/outline.js' },
  { file: 'smart-indent.js', entry: 'src/plugin/smart-indent.js' },
  { file: 'list-continuation.js', entry: 'src/plugin/list-continuation.js', runBy: 'smart-indent.js' },
  { file: 'format-table.js', entry: 'src/plugin/format-table.js' },
  { file: 'reader.js', entry: 'src/plugin/reader.js' },
];

const TEXT = {
  ja: {
    description: 'Markdown の見出しアウトライン、表の整形、リーダー表示',
    outlineLabel: 'Markdown (sakura-md)',
    smartIndentLabel: 'Markdown (sakura-md)',
    formatTable: 'Markdown の表を整形',
    toggleReader: 'Markdown のリーダー表示を切り替え',
    strings: [
      'カーソル位置に Markdown の表がありません。',
      '表はすでに整形されています。',
      '表を整形しました。',
      'リーダー表示に切り替える前に、ファイルを保存してください。',
    ],
  },
  en: {
    description: 'Markdown heading outline, table formatter and reader view',
    outlineLabel: 'Markdown (sakura-md)',
    smartIndentLabel: 'Markdown (sakura-md)',
    formatTable: 'Format Markdown table',
    toggleReader: 'Toggle Markdown reader view',
    strings: [
      'There is no Markdown table at the cursor.',
      'The table is already formatted.',
      'Formatted the table.',
      'Save the file before switching to the reader view.',
    ],
  },
};

const BOM = String.fromCharCode(0xfeff);

/** Sakura requires "Version" to be up to four dot-separated numbers. */
function pluginVersion(version) {
  if (!/^\d+(\.\d+){0,3}$/.test(version))
    throw new Error(`package.json version ${version} is not a Sakura plugin version`);
  return version;
}

/**
 * INI text as Sakura reads it (sakura_core/env/CProfile.cpp): UTF-8 with BOM, CRLF, "key=value"
 * without spaces, ";" starts a comment line.
 *
 * @param {Array<[string, Array<[string, string]>]>} sections
 * @param {string} [comment] first line, as Sakura writes for exported settings
 */
export function ini(sections, comment) {
  const lines = comment === undefined ? [] : [';' + comment];
  sections.forEach(([name, entries], index) => {
    if (index > 0) lines.push('');
    lines.push(`[${name}]`);
    for (const [key, value] of entries) {
      if (/[\r\n]/.test(value)) throw new Error(`${key} must be a single line`);
      lines.push(`${key}=${value}`);
    }
  });
  return BOM + lines.join('\r\n') + '\r\n';
}

function strings(text) {
  return text.strings.map((value, i) => [`S[${i + 1}]`, value]);
}

/** @param {{ version: string, author: string, url: string }} pkg */
export function pluginDef(pkg) {
  const text = TEXT.ja;
  return ini([
    [
      'Plugin',
      [
        ['Id', PLUGIN_ID],
        ['Name', 'sakura-md'],
        ['Description', text.description],
        ['Type', 'wsh'],
        ['Author', pkg.author],
        ['Version', pluginVersion(pkg.version)],
        ['Url', pkg.url],
      ],
    ],
    [
      'Plug',
      [
        ['Outline', 'outline.js'],
        ['Outline.Label', text.outlineLabel],
        ['SmartIndent', 'smart-indent.js'],
        ['SmartIndent.Label', text.smartIndentLabel],
      ],
    ],
    [
      'Command',
      [
        ['C[1]', 'format-table.js'],
        ['C[1].Label', text.formatTable],
        ['C[2]', 'reader.js'],
        ['C[2].Label', text.toggleReader],
      ],
    ],
    ['String', strings(text)],
    // Keep the parsed script text in memory between runs (the help recommends it for handlers
    // that run often).
    ['Wsh', [['UseCache', '1']]],
  ]);
}

/** local/plugin_en_US.def: the keys the plugin help lists as localizable. */
export function pluginDefEnglish(pkg) {
  const text = TEXT.en;
  return ini([
    [
      'Plugin',
      [
        ['Name', 'sakura-md'],
        ['Description', text.description],
        ['Url', pkg.url],
      ],
    ],
    [
      'Plug',
      [
        ['Outline.Label', text.outlineLabel],
        ['SmartIndent.Label', text.smartIndentLabel],
      ],
    ],
    [
      'Command',
      [
        ['C[1].Label', text.formatTable],
        ['C[2].Label', text.toggleReader],
      ],
    ],
    ['String', strings(text)],
  ]);
}

/** Message strings in plugin.def order, for tests that stand in for Plugin.GetString. */
export const MESSAGES = TEXT;
