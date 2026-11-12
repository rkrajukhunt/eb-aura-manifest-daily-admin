const base = require('@aura/config/eslint/base');
const nextPlugin = require('@next/eslint-plugin-next');
const reactHooks = require('eslint-plugin-react-hooks');
const globals = require('globals');

module.exports = [
  { ignores: ['.next/**', 'next-env.d.ts', 'out/**'] },
  ...base,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { project: './tsconfig.json', tsconfigRootDir: __dirname },
    },
  },
  nextPlugin.configs['core-web-vitals'],
  reactHooks.configs.flat.recommended,
  {
    // Node's test runner needs the `.ts` on relative imports; Next does not care.
    files: ['src/**/*.test.ts'],
    rules: { 'no-console': 'off' },
  },
];
