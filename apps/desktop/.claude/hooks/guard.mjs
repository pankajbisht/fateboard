#!/usr/bin/env node
/**
 * PreToolUse guard (Edit / Write / Bash) for apps/desktop. Rules live in rules.mjs (pure, unit tested).
 * block → exit 2 with the reason for Claude. ask → permission prompt for the owner. Fast: no subprocesses.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { applyEdit, checkBash, checkEdit } from './rules.mjs';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const tool = input.tool_name ?? '';
const args = input.tool_input ?? {};
const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();

let verdict = null;
if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) {
    const abs = path.resolve(root, args.file_path ?? args.notebook_path ?? '');
    const file = path.relative(root, abs).split(path.sep).join('/');
    const before = existsSync(abs) ? readFileSync(abs, 'utf8') : '';
    verdict = checkEdit(file, before, applyEdit(before, args));
} else if (tool === 'Bash') {
    verdict = checkBash(args.command ?? '');
}

if (verdict?.action === 'block') {
    process.stderr.write(`[desktop guard] ${verdict.reason}\n`);
    process.exit(2);
}
if (verdict?.action === 'ask') {
    process.stdout.write(
        JSON.stringify({
            hookSpecificOutput: {
                hookEventName: 'PreToolUse',
                permissionDecision: 'ask',
                permissionDecisionReason: `[desktop guardrail] ${verdict.reason} Approve only if you (the owner) want this.`,
            },
        }),
    );
}
process.exit(0);
