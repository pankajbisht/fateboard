import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { applyEdit, checkBash, checkEdit } from '../rules.mjs';

const desktop = path.resolve(import.meta.dirname, '../../..');
const action = (verdict) => verdict?.action ?? null;
const edit = (file, after, before = '') => action(checkEdit(file, before, after));

describe('guard: separation from the web project', () => {
    it('blocks edits of web files, allows only the desktop docs there', () => {
        expect(edit('../web/src/App.tsx', 'x')).toBe('block');
        expect(edit('../web/package.json', 'x')).toBe('block');
        expect(edit('../web/docs/DESKTOP.md', 'x')).toBeNull();
        expect(edit('../web/docs/DECISIONS.md', 'x')).toBeNull();
        expect(edit('../../.github/workflows/desktop-ci.yml', 'x')).toBe('ask');
    });

    it('blocks imports of web source or web libraries', () => {
        for (const line of [
            "import { useStore } from '../../web/src/store';",
            "import x from '@/lib/storage';",
            "import { Canvas } from 'fabric';",
            "import React from 'react';",
            "const s = require('../../../apps/web/src/x');",
        ]) {
            expect(edit('src/main/x.ts', line), line).toBe('block');
        }
        expect(edit('src/main/x.ts', "import path from 'node:path';")).toBeNull();
    });

    it('blocks shell edits of the web project', () => {
        expect(action(checkBash("sed -i '' 's/a/b/' ../web/src/App.tsx"))).toBe('block');
        expect(action(checkBash('echo x > ../web/src/a.ts'))).toBe('block');
        expect(action(checkBash('ls ../web/dist'))).toBeNull();
    });
});

describe('guard: generated files, secrets, signing', () => {
    it.each([
        'renderer/index.html',
        'dist/main/main.js',
        'release/x',
        'package-lock.json',
        '../../pnpm-lock.yaml',
        'node_modules/a/b.js',
        '.env',
    ])('blocks %s', (file) => expect(edit(file, 'x')).toBe('block'));
    it.each(['certs/dev.p12', 'build/win.pfx', 'keys/AuthKey.p8', 'a.pem'])(
        'blocks signing file %s',
        (file) => expect(edit(file, 'x')).toBe('block'),
    );
    it('blocks credentials in text', () => {
        expect(edit('scripts/x.mjs', 'const k = "-----BEGIN PRIVATE KEY-----";')).toBe('block');
        expect(edit('README.md', 'CSC_KEY_PASSWORD=hunter2hunter2')).toBe('block');
        expect(edit('README.md', 'CSC_KEY_PASSWORD=${{ secrets.X }}')).toBeNull();
    });
    it('keeps versions exact', () => {
        expect(edit('package.json', '"electron": "^45.5.0"')).toBe('block');
        expect(edit('package.json', '"electron": "45.6.0"')).toBeNull();
    });
});

describe('guard: Electron security', () => {
    it.each([
        'sandbox: false,',
        'contextIsolation: false,',
        'nodeIntegration: true,',
        'webviewTag: true,',
        "\"script-src 'self' 'unsafe-eval'\",",
        '"script-src \'self\' https://cdn.example.com",',
        "void window.loadFile('index.html');",
        "void window.loadURL('https://example.com');",
        "contextBridge.exposeInMainWorld('x', { ipcRenderer });",
        "ipcMain.on('save', handler);",
        "app.commandLine.appendSwitch('no-sandbox');",
    ])('asks before %s', (line) => expect(edit('src/main/policy.ts', line)).toBe('ask'));

    it('does not flag tests that assert the secure values', () => {
        expect(
            edit('src/main/__tests__/policy.test.ts', 'nodeIntegration: false, sandbox: true,'),
        ).toBeNull();
        expect(edit('e2e/smoke.spec.ts', 'expect(csp).not.toMatch(/unsafe-eval/);')).toBeNull();
    });

    it('asks when a fuse leaves its secure value', () => {
        const yml = readFileSync(path.join(desktop, 'electron-builder.yml'), 'utf8');
        expect(
            edit('electron-builder.yml', yml.replace('runAsNode: false', 'runAsNode: true'), yml),
        ).toBe('ask');
        expect(
            edit(
                'electron-builder.yml',
                yml.replace('onlyLoadAppFromAsar: true', 'onlyLoadAppFromAsar: false'),
                yml,
            ),
        ).toBe('ask');
        expect(edit('electron-builder.yml', `${yml}\n# comment\n`, yml)).toBeNull();
    });
});

describe('guard: hiding failures', () => {
    it.each([
        "it.skip('x', () => {});",
        "test.only('x', () => {});",
        '// @ts-ignore',
        '/* eslint-disable */',
    ])('asks before %s', (line) => expect(edit('src/main/__tests__/x.test.ts', line)).toBe('ask'));
    it('asks before deleting tests', () => {
        expect(action(checkBash('rm src/main/__tests__/policy.test.ts'))).toBe('ask');
        expect(action(checkBash('git rm e2e/smoke.spec.ts'))).toBe('ask');
    });
});

describe('guard: shell', () => {
    it.each([
        'git commit -m x --no-verify',
        'git push --force origin main',
        'npm publish',
        'npx electron-builder --publish always',
        'rm -rf ~',
    ])('blocks %s', (cmd) => expect(action(checkBash(cmd))).toBe('block'));
    it.each([
        'security delete-generic-password -s "Fateboard Safe Storage"',
        'npm install-scripts approve foo',
    ])('asks before %s', (cmd) => expect(action(checkBash(cmd))).toBe('ask'));
    it.each([
        'npm run check',
        'npx electron-builder --dir --publish never',
        'git push --force-with-lease',
        'git status',
    ])('allows %s', (cmd) => expect(action(checkBash(cmd))).toBeNull());
    it('ignores text inside heredocs', () => {
        expect(
            action(checkBash("cat > a.md <<'EOF'\nnever use --no-verify or npm publish\nEOF")),
        ).toBeNull();
    });
});

describe('guard: applyEdit', () => {
    it('applies Write, Edit and MultiEdit inputs', () => {
        expect(applyEdit('a', { content: 'b' })).toBe('b');
        expect(applyEdit('a a', { old_string: 'a', new_string: '$&b' })).toBe('$&b a');
        expect(applyEdit('a a', { old_string: 'a', new_string: 'b', replace_all: true })).toBe(
            'b b',
        );
        expect(
            applyEdit('ab', {
                edits: [
                    { old_string: 'a', new_string: 'x' },
                    { old_string: 'b', new_string: 'y' },
                ],
            }),
        ).toBe('xy');
    });
});

describe('guard.mjs end to end', () => {
    const run = (payload) => {
        try {
            const out = execFileSync('node', [path.join(desktop, '.claude/hooks/guard.mjs')], {
                input: JSON.stringify(payload),
                env: { ...process.env, CLAUDE_PROJECT_DIR: desktop },
                encoding: 'utf8',
            });
            return { code: 0, out };
        } catch (error) {
            return { code: error.status, out: String(error.stderr) };
        }
    };
    it('exits 2 on block, prints an ask decision, stays silent otherwise', () => {
        expect(run({ tool_name: 'Bash', tool_input: { command: 'npm publish' } }).code).toBe(2);
        const asked = run({
            tool_name: 'Write',
            tool_input: { file_path: 'src/main/x.ts', content: 'sandbox: false' },
        });
        expect(asked.code).toBe(0);
        expect(JSON.parse(asked.out).hookSpecificOutput.permissionDecision).toBe('ask');
        expect(run({ tool_name: 'Bash', tool_input: { command: 'npm test' } })).toEqual({
            code: 0,
            out: '',
        });
    });
});

describe('settings.json', () => {
    const settings = JSON.parse(readFileSync(path.join(desktop, '.claude/settings.json'), 'utf8'));
    it('wires the three hooks', () => {
        const commands = JSON.stringify(settings.hooks);
        for (const hook of ['guard.mjs', 'post-edit.mjs', 'stop-check.mjs'])
            expect(commands).toContain(hook);
    });
    it('denies generated output, secrets and publishing', () => {
        const deny = settings.permissions.deny.join('\n');
        for (const rule of [
            'Edit(./renderer/**)',
            'Edit(./release/**)',
            'Read(./.env)',
            'Bash(npm publish *)',
        ]) {
            expect(deny).toContain(rule);
        }
    });
});
