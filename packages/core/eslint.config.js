// ESLint for @fateboard/core. The import ban is the editor-time twin of src/__tests__/purity.test.ts.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { globalIgnores } from 'eslint/config';

/** Core is pure: no UI, canvas, store or app code, so web, desktop and servers can all depend on it. */
const appCode = {
    patterns: [
        {
            group: ['react', 'react-dom', 'react/*', 'fabric', 'paper', 'zustand'],
            message: '@fateboard/core is framework-free (packages/core/README.md).',
        },
        {
            group: [
                '@/*',
                '@',
                '@store',
                '@store/*',
                '@lib',
                '@lib/*',
                '@components',
                '@components/*',
            ],
            message: 'Core never imports app code; move the shared part into core instead.',
        },
        {
            group: ['**/apps/**', '../../*'],
            message: 'Core never reaches outside its own package.',
        },
    ],
};

export default tseslint.config([
    globalIgnores(['coverage', 'node_modules']),
    {
        files: ['**/*.{ts,js}'],
        extends: [js.configs.recommended, ...tseslint.configs.recommended],
        languageOptions: { globals: globals['shared-node-browser'] },
        rules: {
            'no-restricted-imports': ['error', appCode],
            '@typescript-eslint/no-explicit-any': 'error',
        },
    },
]);
