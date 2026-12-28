import vue from 'eslint-plugin-vue'
import globals from 'globals'
import ts from 'typescript-eslint'

export default [
  // Vendored userscripts share globals supplied by their host and companion library.
  { ignores: ['**/generated/**', 'scripts/vendor/**'] },
  ...vue.configs['flat/essential'],
  {
    files: ['**/*.{js,mjs,cjs,ts,vue}'],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-undef': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'no-cond-assign': 'error',
      'no-async-promise-executor': 'error',
      'no-fallthrough': 'error',
      'no-unsafe-finally': 'error',
      'vue/multi-word-component-names': 'off',
    }
  },
  { files: ['scripts/**', 'tests/**'], languageOptions: { globals: globals.node } },
  { files: ['**/*.ts'], languageOptions: { parser: ts.parser }, rules: { 'no-undef': 'off' } },
  { files: ['**/*.vue'], languageOptions: { parserOptions: { parser: ts.parser } } },
]
