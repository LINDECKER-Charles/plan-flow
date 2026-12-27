const eslint = require('@eslint/js');
const { defineConfig, globalIgnores } = require('eslint/config');
const angular = require('angular-eslint');
const prettier = require('eslint-config-prettier');
const tseslint = require('typescript-eslint');

module.exports = defineConfig(
  globalIgnores([
    '.angular/',
    'coverage/',
    'crates/',
    'dist/',
    'src-tauri/',
    'target/',
    'artifacts/',
  ]),
  {
    files: ['src/**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
  },
  { files: ['src/**/*.html'], extends: [angular.configs.templateRecommended] },
  prettier,
);
