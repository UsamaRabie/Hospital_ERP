import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/', 'node_modules/', 'coverage/'],
  },
  ...tseslint.configs.recommended,
  {
    name: 'doctor-zone/backend',
    rules: {
      // The codebase predates strict typing; `any` is used pervasively across
      // service/controller layers. Keep it visible but non-blocking while the
      // legacy code is migrated module-by-module.
      '@typescript-eslint/no-explicit-any': 'warn',

      // Express decorators rely on positional parameters even when unused
      // (e.g. error middleware 4-arity `_next`), and several aggregation
      // helpers destructure slots they don't read. Underscore-prefixed names
      // declare that intent explicitly.
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          args: 'after-used',
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  },
);