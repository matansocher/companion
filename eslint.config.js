import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const sharedRules = {
  '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/consistent-type-imports': 'error',
  'no-nested-ternary': 'error',
};

export default defineConfig([
  globalIgnores(['**/dist', '**/node_modules', '**/coverage', '.nx', '.claude/worktrees']),

  // TypeScript sources: type-aware rules
  {
    files: ['projects/*/*/src/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      ecmaVersion: 2022,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: sharedRules,
  },

  // Chrome extension UI (browser + React)
  {
    files: ['projects/apps/companion/src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: {
      globals: { ...globals.browser, chrome: 'readonly' },
    },
  },

  // Node API and shared lib
  {
    files: ['projects/apps/companion-api/src/**/*.ts', 'projects/libs/shared/src/**/*.ts'],
    languageOptions: {
      globals: globals.node,
    },
  },

  // Extension service worker (plain JS, no DOM)
  {
    files: ['projects/apps/companion/public/**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.serviceworker, chrome: 'readonly' },
    },
  },

  // Tooling config files (no type information)
  {
    files: ['**/*.config.{ts,js,mjs,cjs}', 'scripts/**/*.{js,mjs}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
  },
]);
