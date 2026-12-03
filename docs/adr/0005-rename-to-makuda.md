# 0005: Rename the plugin from sakura-md to makuda

- Status: accepted
- Date: 2026-12-03

## Context

The plugin was published as sakura-md in the GitHub organization sakura-md. Sakura Editor's
own organization is sakura-editor, so the name could be read as part of the Sakura Editor
project, which it is not.

The new name, makuda, is さくら (sakura) with its consonants replaced by the m, k and d of
Markdown. It lives in the organization makuda-md, as makuda-md/makuda. The GitHub name makuda
itself belongs to an unrelated account.

Two releases (0.1.0 and 0.1.1) had been published under the old name.

## Decision

- **Kept**: `PLUGIN_ID`. Sakura keys the user's settings to it (see `docs/development.md`), and it
  does not contain the name.
- **Changed**: everything that shows the name. The plugin folder and zip (`makuda`,
  `makuda-<version>.zip`), the plugin name, the outline method label (`Markdown (makuda)`), the
  reader type names, the reader view's temporary folder (`%TEMP%\makuda`), the reader session
  header, the test profiles and the repository links.
- **Compatibility**: a reader view opened by sakura-md 0.1.x still switches back to its
  document. Its session file is next to the reader file, wherever that is, and the session
  parser also accepts the old header (`sakura-md reader session 1`). The reader type imported
  from sakura-md keeps working, because it selects files by the `mdreader` extension and the
  outline by `PLUGIN_ID`.
- **Upgrade**: because the folder name changed, users delete the old `sakura-md` plugin folder
  before installing makuda. How Sakura treats a second folder with the same plugin Id is not
  tested, so the README and the changelog ask for the deletion instead of relying on it.
- The old organization sakura-md is kept, so that its name cannot be taken and GitHub keeps
  redirecting the old repository links.
