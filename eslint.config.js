// SPDX-License-Identifier: MIT
import tseslint from 'typescript-eslint';

export default tseslint.config(
  ...tseslint.configs.recommended,
  {
    rules: {
      // `_`-prefixed parameters mark unimplemented scaffold stubs.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // tests/blind/ is authored by the opposite-family coder and must not be
    // touched; sw-template.js is a plain-JS worker template read at build time.
    ignores: ['dist', 'node_modules', 'tests/blind', 'src/platform/sw-template.js'],
  },
);
