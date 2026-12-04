import js from '@eslint/js';
import globals from 'globals';
import { defineConfig } from 'eslint/config';

export default defineConfig([
  { ignores: ['dist/'] },
  js.configs.recommended,
  {
    files: ['scripts/**', 'test/unit/**', 'eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // Code that runs inside Sakura Editor, where the editor provides these objects.
    files: ['src/sakura/**', 'src/plugin/**'],
    languageOptions: { globals: { Editor: 'readonly', Plugin: 'readonly', Outline: 'readonly', Indent: 'readonly' } },
  },
  {
    // Windows Script Host objects are created only by the wrappers in src/sakura.
    files: ['src/sakura/**'],
    languageOptions: { globals: { ActiveXObject: 'readonly' } },
  },
  {
    // Hand-written for Windows JScript: ECMAScript 3 script, run by cscript or Sakura.
    files: ['test/jscript/runner.js'],
    languageOptions: {
      ecmaVersion: 3,
      sourceType: 'script',
      globals: {
        ActiveXObject: 'readonly',
        ScriptEngine: 'readonly',
        ScriptEngineMajorVersion: 'readonly',
        ScriptEngineMinorVersion: 'readonly',
        ScriptEngineBuildVersion: 'readonly',
        SAKURA_MD_TEST: 'readonly',
        CASES: 'readonly',
        RESULT_FILE: 'readonly',
      },
    },
  },
]);
