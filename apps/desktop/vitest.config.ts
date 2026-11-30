import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: [
            'src/**/*.test.ts',
            '.claude/hooks/__tests__/*.test.mjs',
            'scripts/__tests__/*.test.mjs',
        ],
        environment: 'node',
        coverage: {
            provider: 'v8',
            reporter: ['text-summary', 'html'],
            // Pure rule modules are unit tested; Electron wiring (main, security, protocol) is covered by E2E.
            include: ['src/main/**/*.ts'],
            exclude: [
                'src/main/__tests__/**',
                'src/main/main.ts',
                'src/main/security.ts',
                'src/main/protocol.ts',
            ],
            thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
        },
    },
});
