import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import globals from 'globals'
import prettier from 'eslint-plugin-prettier/recommended'

export default tseslint.config(
  {
    ignores: [
      'artifacts/**',
      'cache/**',
      'cache_forge/**',
      'coverage/**',
      'deployments/**',
      'dist/**',
      'lib/**',
      'node_modules/**',
      'out/**',
      'typechain/**',
    ],
  },

  js.configs.recommended,

  // Type-aware linting, on purpose. `tsc` already catches type errors, so the value here is the
  // rules it cannot express, above all `no-floating-promises`: nearly every deploy helper is an
  // async call that queues a Safe transaction, and a missing `await` drops it from the batch
  // silently, with no type error and no runtime failure.
  ...tseslint.configs.recommendedTypeChecked,
  {
    files: ['**/*.ts'],
    languageOptions: {
      globals: globals.node,
      parserOptions: {projectService: true, tsconfigRootDir: import.meta.dirname},
    },
    rules: {
      // hardhat-deploy's `read`/`get`/`execute` are typed as `any`, so the no-unsafe-* family
      // fires on correct code throughout the deploy layer. Warn rather than error: still visible,
      // never a reason to ignore the promise rules above.
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      // `const {read, execute} = deployments` is the idiom in every deploy script here, and this
      // rule flags all of it. hardhat-deploy's helpers do not depend on `this`, so the unbound
      // reference it warns about cannot occur.
      '@typescript-eslint/unbound-method': 'off',
      // A style smell, not a correctness one. The promise-correctness rules above stay errors.
      '@typescript-eslint/require-await': 'warn',
    },
  },

  // This file and any other config are outside the tsconfig project.
  {files: ['**/*.{js,mjs,cjs}'], ...tseslint.configs.disableTypeChecked},

  prettier,
)
