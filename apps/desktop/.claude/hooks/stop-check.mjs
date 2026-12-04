#!/usr/bin/env node
/**
 * Stop hook: when Claude edited TypeScript / scripts this session, run `tsc --noEmit` and the related unit tests
 * (`vitest related`) before the turn ends. Failure exits 2 so Claude fixes it; a second failure in a row only
 * reports (`stop_hook_active`), so it never loops. Success clears the list. Nothing edited = no-op.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { clearTouched, readTouched } from './state.mjs';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const touched = readTouched(input.session_id).filter((f) => existsSync(path.join(root, f)));
if (!touched.length) process.exit(0);

const tail = (text, lines = 40) => text.trim().split('\n').slice(-lines).join('\n');
const bin = (name) => path.join(root, 'node_modules', '.bin', name);
const run = (cmd, args) => {
    const r = spawnSync(cmd, args, {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, CI: '1' },
    });
    return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

const failures = [];
const types = run(bin('tsc'), ['--noEmit']);
if (!types.ok) failures.push(`tsc --noEmit failed:\n${tail(types.out)}`);

const related = touched.filter((f) => /^(src|\.claude\/hooks)\//.test(f));
if (related.length) {
    const tests = run(bin('vitest'), ['related', '--run', ...related]);
    if (!tests.ok && !/No test files found/i.test(tests.out)) {
        failures.push(`vitest related ${related.join(' ')} failed:\n${tail(tests.out)}`);
    }
}

if (!failures.length) {
    clearTouched(input.session_id);
    process.exit(0);
}
const report = failures.join('\n\n');
if (input.stop_hook_active) {
    process.stdout.write(
        JSON.stringify({ systemMessage: `[stop-check] still failing:\n${tail(report, 20)}` }),
    );
    process.exit(0);
}
process.stderr.write(`[stop-check] Not done yet: fix these before finishing.\n\n${report}\n`);
process.exit(2);
