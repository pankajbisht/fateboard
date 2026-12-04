#!/usr/bin/env node
/**
 * PostToolUse (Edit / Write): format the edited file with Prettier, then ESLint it (errors exit 2).
 * TypeScript / script files are recorded for stop-check.mjs (type-check + related tests at the end of the turn).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { recordTouched } from './state.mjs';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const abs = path.resolve(root, input.tool_input?.file_path ?? '');
const file = path.relative(root, abs).split(path.sep).join('/');

if (file.startsWith('../') || !existsSync(abs)) process.exit(0);
if (!/^(src|e2e|scripts|\.claude)\/|^[\w.-]+\.(ts|ya?ml|json|md)$/.test(file)) process.exit(0);

if (/\.(ts|mts|mjs|js|json|md|ya?ml)$/.test(file) && file !== 'package-lock.json') {
    try {
        execFileSync(
            path.join(root, 'node_modules', '.bin', 'prettier'),
            ['--write', '--log-level', 'warn', file],
            {
                cwd: root,
                stdio: ['ignore', 'pipe', 'pipe'],
            },
        );
    } catch (error) {
        process.stderr.write(
            `[post-edit] Prettier could not format ${file}:\n${error.stderr || error.message}\n`,
        );
        process.exit(2);
    }
}

if (/\.(ts|mts|mjs)$/.test(file)) {
    recordTouched(input.session_id, file);
    try {
        execFileSync(
            path.join(root, 'node_modules', '.bin', 'eslint'),
            ['--no-warn-ignored', file],
            {
                cwd: root,
                encoding: 'utf8',
                stdio: ['ignore', 'pipe', 'pipe'],
            },
        );
    } catch (error) {
        process.stderr.write(
            `[post-edit] ESLint errors in ${file} (fix them now):\n${error.stdout || error.message}\n`,
        );
        process.exit(2);
    }
}
process.exit(0);
