// Type settings for the reader view, as a file for Sakura Editor's type import
// (タイプ別設定一覧 → インポート). The format is what Sakura 2.4 exports and imports
// (sakura_core/typeprop/CImpExpManager.cpp, CImpExpType): a [Types] section in the format of
// the type settings in sakura.ini (sakura_core/env/CShareData_IO.cpp, ShareData_IO_Type_One),
// a [TypeEx] section naming the outline plugin, and an [Info] section with the settings version.
// The import starts from the basic type (CDlgTypeList::Import), so keys that are not written,
// such as the font, keep the values of the user's basic type.
//
// Colors follow glamour's "light" style (https://github.com/charmbracelet/glamour, MIT), for
// Sakura's default white background. Sakura can color text, color the background, and make
// text bold or underlined; italic and strikethrough are shown with color.

import { ini, PLUGIN_ID } from './plugin-files.mjs';
import { READER_EXTENSION } from '../../src/core/reader-session.js';

/** Sakura 2.4.3's settings structure version (N_SHAREDATA_VERSION); other versions ask first. */
const STRUCTURE_VERSION = 182;
const SAKURA_VERSION = '2.4.3.0';

const WHITE = 'ffffff';
const TEXT = '1c1c1c';

/**
 * The "nInts" key (ShareData_IO_Type_One), in its order. Sakura's own export always writes it.
 * The values are Sakura's defaults (sakura_core/types/CType.cpp, _DefaultConfig) except index
 * and English word wrap.
 */
export const TYPE_INTS = [
  // Index of the type. It must not be 0: CImpExpType::Import treats index 0 as the basic type
  // and replaces the imported name and extensions with the basic type's ("基本", none). Any
  // other value is replaced by the index of the added type (CDlgTypeList::Import).
  ['index', 1],
  ['wrap column', 10240],
  ['character spacing', 0],
  ['tab width', 4],
  ['keyword set 1', -1],
  ['keyword set 2', -1],
  ['string escape style', 0],
  ['line numbers per line', 1],
  ['line number separator', 1],
  // Wrap English text at word boundaries, like a reader.
  ['English word wrap', 1],
  ['print setting', 0],
  ['TSV mode', 0],
];

/**
 * Sakura stores colors as Windows COLORREF values (0x00BBGGRR) printed as 6 hex digits.
 *
 * @param {string} rgb 'rrggbb'
 */
export function colorRef(rgb) {
  if (!/^[0-9a-f]{6}$/.test(rgb)) throw new Error(`not an rrggbb color: ${rgb}`);
  return rgb.slice(4, 6) + rgb.slice(2, 4) + rgb.slice(0, 2);
}

/**
 * One color item: "show,bold,text color,background color,underline"
 * (CShareData_IO::IO_ColorSet).
 */
function color({ show = true, bold = false, text = TEXT, back = WHITE, underline = false }) {
  return [show ? 1 : 0, bold ? 1 : 0, colorRef(text), colorRef(back), underline ? 1 : 0].join(',');
}

/**
 * Regex keywords in priority order, each with the color item it uses. Sakura tries them in
 * this order at each position of a line and colors the first match.
 */
export const REGEX_KEYWORDS = [
  // Code block lines, from the gutter to the end of the line.
  { item: 'RK7', pattern: '┃.*$', color: { text: '3a3a3a', back: 'eeeeee' } },
  { item: 'RK1', pattern: '^# .*$', color: { bold: true, text: 'ffff87', back: '5f5fff' } },
  { item: 'RK2', pattern: '^#{2,6} .*$', color: { bold: true, text: '005fff' } },
  { item: 'RK6', pattern: '`[^`]+`', color: { text: 'ff5f5f', back: 'e4e4e4' } },
  { item: 'RK3', pattern: '\\*\\*[^*]+\\*\\*', color: { bold: true } },
  { item: 'RK4', pattern: '\\*[^*\\s][^*]*\\*', color: { underline: true } },
  { item: 'RK5', pattern: '~~[^~]+~~', color: { text: '949494' } },
  { item: 'RK9', pattern: 'Image: .*? →', color: { text: '767676' } },
  // Table lines, quote gutters and rules.
  { item: 'RK8', pattern: '[│─┼]+', color: { text: 'b2b2b2' } },
];

/** Color items: text, URLs, regex keywords; editor marks that do not belong in a reader are hidden. */
function colorEntries() {
  const entries = [
    ['C[TXT]', color({})],
    ['C[URL]', color({ text: '00af87', underline: true })],
  ];
  for (const keyword of REGEX_KEYWORDS) entries.push([`C[${keyword.item}]`, color(keyword.color)]);
  // Line numbers, ruler, tab / full-width space / line end / end of file marks, and the
  // coloring of numbers, brackets, quoted strings and comments.
  for (const item of ['LNO', 'RUL', 'TAB', 'ZEN', 'EOL', 'EOF', 'NUM', 'BRC', 'SQT', 'WQT', 'CMT']) {
    entries.push([`C[${item}]`, color({ show: false, text: '6c6c6c' })]);
  }
  return entries;
}

/**
 * @param {'ja' | 'en'} language
 */
export function readerTypeIni(language) {
  const name = language === 'ja' ? 'Markdown リーダー (sakura-md)' : 'Markdown reader (sakura-md)';
  return ini(
    [
      [
        'Types',
        [
          ['szTypeName', name],
          ['szTypeExts', READER_EXTENSION],
          ['nInts', TYPE_INTS.map(([, value]) => value).join(',')],
          // Wrap at the window edge (WRAP_WINDOW_WIDTH), like a reader.
          ['nTextWrapMethod', '2'],
          ['bUseRegexKeyword', '1'],
          ...REGEX_KEYWORDS.map((keyword, i) => [
            `RxKey[${String(i).padStart(3, '0')}]`,
            `${keyword.item},/${keyword.pattern}/k`,
          ]),
          ...colorEntries(),
        ],
      ],
      [
        'TypeEx',
        [
          // The reader text keeps "#" headings, so the plugin's outline works on it too.
          ['szPluginOutlineName', 'sakura-md'],
          ['szPluginOutlineId', PLUGIN_ID],
        ],
      ],
      [
        'Info',
        [
          ['szVersion', SAKURA_VERSION],
          ['vStructureVersion', String(STRUCTURE_VERSION)],
        ],
      ],
    ],
    ' タイプ別設定 Ver1',
  );
}
