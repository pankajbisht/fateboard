// ESLint for the desktop project (separate from apps/web's config). Type-aware rules for TypeScript, plus
// desktop-specific bans that back up the Claude guard: no web imports, no unsafe Electron IPC patterns.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const webImports = {
    patterns: [
        {
            group: [
                '**/web/**',
                '**/apps/web/**',
                '@/*',
                '@store/*',
                '@components/*',
                '@lib/*',
                '@hooks/*',
            ],
            message: 'Desktop never imports web source; it uses the web build (npm run web:copy).',
        },
        {
            group: ['react', 'react-dom', 'fabric', 'zustand'],
            message: 'Web libraries do not belong in the desktop shell.',
        },
    ],
};

export default tseslint.config(
    {
        ignores: [
            'dist',
            'renderer',
            'release',
            'node_modules',
            'coverage',
            'playwright-report',
            'test-results',
        ],
    },
    js.configs.recommended,
    {
        files: ['**/*.ts'],
        extends: [...tseslint.configs.recommendedTypeChecked],
        languageOptions: {
            globals: globals.node,
            parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
        },
        rules: {
            '@typescript-eslint/no-floating-promises': 'error',
            '@typescript-eslint/no-explicit-any': 'error',
            'no-restricted-imports': ['error', webImports],
            'no-restricted-syntax': [
                'error',
                {
                    selector:
                        "CallExpression[callee.object.name='ipcMain'][callee.property.name='on']",
                    message: 'Use ipcMain.handle with a sender check (skill desktop-ipc).',
                },
                {
                    selector: "CallExpression[callee.property.name='sendSync']",
                    message: 'Synchronous IPC is not allowed.',
                },
                {
                    selector: "CallExpression[callee.property.name='loadFile']",
                    message: 'Windows load app://fateboard only.',
                },
            ],
        },
    },
    {
        files: ['**/*.mjs', '**/*.js'],
        languageOptions: { globals: globals.node, sourceType: 'module' },
        rules: { 'no-restricted-imports': ['error', webImports] },
    },
);
