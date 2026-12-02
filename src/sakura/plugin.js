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
