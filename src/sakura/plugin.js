// Plugin object wrappers (Sakura plugin help: "Pluginオブジェクト").

/**
 * Localized message S[n] from plugin.def ([String] section, overridden by
 * local/plugin_<lang>.def).
 *
 * @param {number} index
 */
export function message(index) {
  return Plugin.GetString(index);
}

/** The plugin's folder (Plugin.GetPluginDir). */
export function pluginFolder() {
  return Plugin.GetPluginDir();
}

/**
 * The character whose input started a SmartIndent plug, "\r" for Enter (Sakura plugin help:
 * "SmartIndentオブジェクト", Indent.GetChar).
 */
export function typedCharacter() {
  return Indent.GetChar();
}
