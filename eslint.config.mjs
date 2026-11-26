import globals from 'globals';

export default [
  {
    files: ['**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      'no-unused-vars': ['error', { args: 'none' }],
      'no-undef': 'error',
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-redeclare': 'error',
      // A shadowed name once broke rendering: `at` (time) hid the depth-queue `at`.
      'no-shadow': 'error',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
];
