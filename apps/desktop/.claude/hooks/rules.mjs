/**
 * Pure guard rules for the desktop project (no I/O), used by guard.mjs and tested by
 * __tests__/guard.test.mjs. Self-contained on purpose: nothing is imported from apps/web (separation rule).
 *   block: never acceptable (secrets, signing material, generated files, web source, publishing, skipping hooks).
 *   ask:   sometimes legitimate but always the owner's call (weakening Electron security, hiding test failures).
 */

/** @typedef {{ action: 'block' | 'ask', reason: string }} Verdict */

const block = (reason) => ({ action: 'block', reason });
const ask = (reason) => ({ action: 'ask', reason });

/** Paths (relative to apps/desktop) that only tools write. */
const GENERATED = [
    [/^node_modules\//, 'never edit node_modules'],
    [
        /^(dist|renderer|release|test-results|playwright-report)\//,
        'generated output, not edited by hand',
    ],
    [/^build\/icon\.png$/, 'copied from the web build by pnpm run web:copy'],
    [
        /(^|\/)(pnpm-lock\.yaml|package-lock\.json)$/,
        'the lockfile (root pnpm-lock.yaml) changes only through pnpm install',
    ],
    [/(^|\/)\.env(\.[^/]+)?$/, 'never edit .env files (secrets)'],
];

/** Signing material and keys: never in the repo (DESKTOP.md §5.4, `release` environment only). */
const SIGNING_FILE = /\.(p12|pfx|pem|key|p8|cer|cert|keystore|provisionprofile)$/i;

const SECRETS = [
    /-----BEGIN (RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/,
    /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
    /\bsk-(ant-)?[A-Za-z0-9_-]{32,}\b/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\b(CSC_KEY_PASSWORD|CSC_LINK|WIN_CSC_KEY_PASSWORD|APPLE_APP_SPECIFIC_PASSWORD|APPLE_PASSWORD|TAURI_SIGNING_PRIVATE_KEY(_PASSWORD)?)\s*[:=]\s*['"]?[^\s'"$]{6,}/,
];

/** Changes that weaken the Electron security model (DESKTOP.md §5.2). */
const WEAKENING = [
    [
        /\b(sandbox|contextIsolation|webSecurity|safeDialogs)\s*:\s*false\b/,
        'turns off sandbox / isolation / web security',
    ],
    [
        /\b(nodeIntegration\w*|allowRunningInsecureContent|experimentalFeatures|webviewTag|navigateOnDragDrop)\s*:\s*true\b/,
        'gives the page Node.js, insecure content, webviews or experimental features',
    ],
    [/unsafe-eval|'unsafe-hashes'|'wasm-unsafe-eval'/, 'allows eval in the CSP'],
    [/script-src[^;\n]*(https?:|\*)/, 'allows remote scripts in the CSP'],
    [
        /\bloadFile\s*\(|['"`]file:\/\/|loadURL\s*\(\s*['"`]https?:/,
        'loads file:// or a remote URL in a window',
    ],
    [/exposeInMainWorld\s*\([^)]*\bipcRenderer\b/, 'exposes ipcRenderer to the page'],
    [
        /\bipcMain\.on\s*\(|\bsendSync\s*\(/,
        'uses ipcMain.on / sendSync (use ipcMain.handle with sender checks)',
    ],
    [
        /\b(disable-web-security|no-sandbox|ignore-certificate-errors|disable-site-isolation-trials|allow-file-access-from-files)\b/,
        'adds a Chromium switch that disables security',
    ],
    [
        /\bset(Permission(Request|Check)Handler)\s*\([^)]*=>\s*(callback\s*\(\s*true|true)\b/,
        'allows every permission',
    ],
];

/** Fuse values electron-builder.yml must keep. */
const SECURE_FUSES = {
    runAsNode: 'false',
    enableNodeOptionsEnvironmentVariable: 'false',
    enableNodeCliInspectArguments: 'false',
    grantFileProtocolExtraPrivileges: 'false',
    enableCookieEncryption: 'true',
    enableEmbeddedAsarIntegrityValidation: 'true',
    onlyLoadAppFromAsar: 'true',
};

/** Markers that hide a failure instead of fixing it. */
const HIDING = [
    [/\b(it|test|describe)\.(skip|only|todo)\s*\(|\btest\.fixme\s*\(/, 'a skipped / focused test'],
    [/@ts-(ignore|nocheck|expect-error)/, 'a TypeScript suppression'],
    [/eslint-disable(?![^\n]*--)/, 'an eslint-disable without a reason'],
];

/** Imports of web source or web-only libraries (separation rule, owner 2026-11-30). */
const WEB_IMPORT =
    /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"](?:(?:\.\.\/)+web\/|[^'"]*apps\/web\/|@\/|@(?:store|components|lib|hooks)\/|react(?:-dom)?['"/]|fabric['"/]|zustand['"/])/;

const addedLines = (before, after) => {
    const old = new Set(before.split('\n'));
    return after.split('\n').filter((line) => !old.has(line));
};

const fuseValue = (yml, name) => new RegExp(`^\\s+${name}:\\s*(\\w+)\\s*$`, 'm').exec(yml)?.[1];

/**
 * @param {string} file path relative to apps/desktop, forward slashes (may start with ../)
 * @param {string} before file content before the edit ('' if new)
 * @param {string} after file content after the edit
 * @returns {Verdict | null}
 */
export function checkEdit(file, before, after) {
    if (file.startsWith('../')) {
        if (/^(\.\.\/)+pnpm-lock\.yaml$/.test(file)) {
            return block(`${file}: the lockfile changes only through pnpm install.`);
        }
        if (/^\.\.\/web\/docs\/(DESKTOP|DECISIONS)\.md$/.test(file)) return null;
        if (/^\.\.\/web\//.test(file)) {
            return block(
                `${file}: desktop work never edits the web project (separation rule). Desktop docs: ../web/docs/DESKTOP.md.`,
            );
        }
        return ask(`${file} is outside apps/desktop (CI, shared config).`);
    }
    for (const [re, why] of GENERATED) if (re.test(file)) return block(`${file}: ${why}.`);
    if (SIGNING_FILE.test(file))
        return block(`${file}: signing keys and certificates never go in the repo.`);

    const added = addedLines(before, after);
    const text = added.join('\n');
    if (SECRETS.some((re) => re.test(text)))
        return block(`${file}: the new text looks like a credential.`);

    if (/\.(ts|mts|mjs|js)$/.test(file) && WEB_IMPORT.test(text)) {
        return block(
            `${file}: imports web source or a web library; desktop uses only the web build (npm run web:copy).`,
        );
    }
    if (file === 'package.json') {
        if (/"[^"]+":\s*"[\^~]\d/.test(text))
            return block('package.json: versions are exact (no ^ or ~).');
        if (/"allowScripts"/.test(after) && /":\s*true/.test(text)) {
            return ask('package.json approves a new install script; say why it is needed.');
        }
    }

    const isTest = /(__tests__\/|\.test\.|\.spec\.|^e2e\/)/.test(file);
    if (!isTest) {
        for (const [re, why] of WEAKENING) {
            if (added.some((line) => re.test(line) && !/^\s*(\/\/|\*|#)/.test(line))) {
                return ask(`${file} ${why}. This weakens desktop security (DESKTOP.md §5.2).`);
            }
        }
    }
    if (file === 'electron-builder.yml') {
        for (const [name, secure] of Object.entries(SECURE_FUSES)) {
            if (fuseValue(before, name) === secure && fuseValue(after, name) !== secure) {
                return ask(`electron-builder.yml changes the ${name} fuse away from ${secure}.`);
            }
        }
        if (/^\s*publish:/m.test(text))
            return ask('electron-builder.yml adds a publish target (releases are D5, CI only).');
    }
    if (/\.(ts|mts|mjs|js)$/.test(file)) {
        for (const [re, why] of HIDING) {
            if (added.some((line) => re.test(line)))
                return ask(`${file} adds ${why}: this hides a failure instead of fixing it.`);
        }
    }
    return null;
}

/**
 * @param {string} command the Bash command
 * @returns {Verdict | null}
 */
export function checkBash(command) {
    // Heredoc bodies are data (a doc may mention --no-verify), not commands.
    const cmd = String(command).replace(
        /<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\s|$)/g,
        '<<heredoc',
    );
    const parts = cmd.split(/&&|\|\||[;|\n]/).map((part) => part.trim());
    const runs = (re) => parts.some((part) => re.test(part));

    if (
        runs(/^git\s+(commit|push|merge|rebase|am|cherry-pick)\b.*\s--no-verify\b/) ||
        runs(/^git\s+commit\b.*\s-n\b/)
    ) {
        return block('never skip git hooks (--no-verify / -n).');
    }
    if (runs(/^git\s+push\b.*(\s--force(?!-with-lease)\b|\s-f\b)/)) return block('no force push.');
    if (runs(/^npm\s+publish\b/)) return block('the desktop app is never published to npm.');
    if (runs(/electron-builder\b.*--publish\s+(always|onTag|onTagOrDraft)\b/)) {
        return block(
            'publishing releases happens only in CI behind the protected "release" environment (D5).',
        );
    }
    if (/\brm\s+-\w*r\w*\s+(\/|~|\.{1,2}|\*|\$HOME)(\/)?(\s|$)/.test(cmd)) {
        return block('refusing a recursive delete of a root, home or whole-project path.');
    }
    if (runs(/^security\s+(delete|add|import|set)-/))
        return ask('this changes the macOS keychain.');
    if (runs(/^npm\s+install-scripts\s+approve\b/))
        return ask('this approves an install script; say why it is needed.');
    if (
        runs(/^(sed|perl)\b.*\s-[a-zA-Z]*i\b.*\.\.\/web\//) ||
        /(>>?|tee\s)\s*['"]?\.\.\/web\//.test(cmd)
    ) {
        return block('desktop work never edits the web project from the shell (separation rule).');
    }
    if (runs(/^(git\s+)?rm\b.*(__tests__\/|\.test\.ts\b|\.spec\.ts\b|e2e\/)/)) {
        return ask(
            'this deletes tests. A test is removed only with its feature, never to get green.',
        );
    }
    return null;
}

/** Applies an Edit / Write / MultiEdit tool input to the old content (to compare before / after). */
export function applyEdit(before, input) {
    if (typeof input.content === 'string') return input.content;
    const edits = input.edits ?? [input];
    let text = before;
    for (const edit of edits) {
        if (typeof edit.old_string !== 'string' || typeof edit.new_string !== 'string') continue;
        text = edit.replace_all
            ? text.split(edit.old_string).join(edit.new_string)
            : text.replace(edit.old_string, () => edit.new_string);
    }
    return text;
}
