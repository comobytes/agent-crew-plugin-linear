/**
 * The Agent Crew app's ESLint rules, copied from its `tools/lint/eslint.config.js` so that linting needs no app checkout.
 * Here its `server/` block covers the .ts files of `src/`, and its `web/` block all of `src/`. It does not follow the app by itself.
 * Isolated in its own package because typescript-eslint needs the TypeScript 6 API while the plugin builds with TypeScript 7.
 */
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import stylistic from '@stylistic/eslint-plugin';

/** Formatting rules mirror the existing code style: 2 spaces, single quotes, semicolons, compact one-line JSX. */
const formatting = {
  '@stylistic/indent': ['error', 2, { SwitchCase: 1, ignoredNodes: ['TSTypeLiteral', 'TSTypeLiteral *', 'JSXElement *', 'JSXElement', 'JSXAttribute', 'JSXSpreadAttribute', 'ConditionalExpression *'] }],
  '@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'always' }],
  '@stylistic/jsx-quotes': ['error', 'prefer-double'],
  '@stylistic/semi': ['error', 'always'],
  '@stylistic/object-curly-spacing': ['error', 'always'],
  '@stylistic/array-bracket-spacing': ['error', 'never'],
  '@stylistic/arrow-parens': ['error', 'always'],
  '@stylistic/arrow-spacing': 'error',
  '@stylistic/space-before-blocks': 'error',
  '@stylistic/keyword-spacing': 'error',
  '@stylistic/space-infix-ops': 'error',
  '@stylistic/key-spacing': 'error',
  '@stylistic/no-trailing-spaces': 'error',
  '@stylistic/eol-last': 'error',
  '@stylistic/no-multiple-empty-lines': ['error', { max: 1, maxEOF: 1 }],
  '@stylistic/jsx-tag-spacing': 'error',
  '@stylistic/jsx-curly-spacing': ['error', { when: 'never', children: true }],
};

export default tseslint.config(
  { ignores: ['node_modules/', 'server.mjs', 'web.js'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { '@stylistic': stylistic },
    rules: { ...formatting, '@typescript-eslint/no-explicit-any': 'off', '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }] },
  },
  {
    files: ['src/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { react, 'react-hooks': reactHooks },
    settings: { react: { version: 'detect' } },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react/jsx-key': 'error',
      // Styling goes through styled-components (or AntD tokens) — never inline `style`.
      'react/forbid-dom-props': ['error', { forbid: ['style'] }],
      'react/forbid-component-props': ['error', { forbid: ['style'] }],
      // Components are `export const Foo = (props: FooProps) => ...` (arrow functions, never `function` declarations).
      'react/function-component-definition': ['error', { namedComponents: 'arrow-function', unnamedComponents: 'arrow-function' }],
      // Props get a named type/interface declared above the component, never an inline type in the signature.
      'no-restricted-syntax': ['error', {
        selector: 'ObjectPattern > TSTypeAnnotation > TSTypeLiteral',
        message: 'Define the props as a named type (e.g. `type FooProps = { ... }`) instead of an inline type in the function signature.',
      }, {
        // Multi-statement handlers belong above the `return`; JSX only gets `onClick={onClick}` or a one-expression arrow.
        selector: 'JSXAttribute > JSXExpressionContainer > :matches(ArrowFunctionExpression, FunctionExpression) > BlockStatement.body',
        message: 'Move multi-statement handlers out of the JSX: define `const onClick = () => { ... }` above the return and pass `onClick={onClick}`.',
      }],
      // A component that only returns JSX uses an implicit return: `= (props) => (<Jsx />)`, no `{ return (...) }` wrapper.
      'arrow-body-style': ['error', 'as-needed'],
      '@stylistic/jsx-wrap-multilines': ['error', { declaration: 'parens-new-line', assignment: 'parens-new-line', return: 'parens-new-line', arrow: 'parens-new-line', condition: 'ignore', logical: 'ignore', prop: 'ignore' }],
      // One JSX prop per line once a tag has more than one prop.
      '@stylistic/jsx-max-props-per-line': ['error', { maximum: 1, when: 'always' }],
      '@stylistic/jsx-first-prop-new-line': ['error', 'multiline-multiprop'],
      '@stylistic/jsx-indent': ['error', 2],
      '@stylistic/jsx-indent-props': ['error', 2],
      '@stylistic/jsx-closing-bracket-location': ['error', 'tag-aligned'],
    },
  },
);
