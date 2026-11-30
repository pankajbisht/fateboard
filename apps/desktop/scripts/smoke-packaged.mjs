// Smoke check of the PACKAGED app in release/ (after `electron-builder --dir`). Playwright cannot attach to it
// (the fuses and the debug-switch guard block debuggers, on purpose), so this checks from the outside:
//   1. every fuse has the value electron-builder.yml asks for;
//   2. the app starts and keeps running (catches crash-on-launch, e.g. a broken macOS signature);
//   3. the app exits when started with a remote-debugging switch.
// Linux CI: run under xvfb-run. macOS: --use-mock-keychain avoids the keychain prompt of an unsigned build.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FuseState, FuseV1Options, getCurrentFuseWire } from '@electron/fuses';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const release = path.join(desktop, 'release');

function findApp() {
    const dirs = existsSync(release) ? readdirSync(release) : [];
    for (const dir of dirs) {
        const base = path.join(release, dir);
        const candidates =
            process.platform === 'darwin'
                ? [path.join(base, 'Fateboard.app')]
                : process.platform === 'win32'
                  ? [path.join(base, 'Fateboard.exe')]
                  : [path.join(base, 'fateboard-desktop'), path.join(base, 'fateboard')];
        const found = candidates.find((c) => existsSync(c));
        if (found) return found;
    }
    throw new Error(
        `[smoke] no packaged app in ${release}; run "npx electron-builder --dir" first`,
    );
}

const appPath = findApp();
const executable =
    process.platform === 'darwin' ? path.join(appPath, 'Contents', 'MacOS', 'Fateboard') : appPath;
const failures = [];

// 1. Fuses
const expected = {
    RunAsNode: false,
    EnableCookieEncryption: true,
    EnableNodeOptionsEnvironmentVariable: false,
    EnableNodeCliInspectArguments: false,
    EnableEmbeddedAsarIntegrityValidation: true,
    OnlyLoadAppFromAsar: true,
    GrantFileProtocolExtraPrivileges: false,
};
const wire = await getCurrentFuseWire(appPath);
for (const [name, want] of Object.entries(expected)) {
    const state = wire[FuseV1Options[name]];
    const enabled = state === FuseState.ENABLE || state === FuseState.ENABLE_PUBLIC;
    if (enabled !== want)
        failures.push(`fuse ${name} is ${enabled ? 'on' : 'off'}, expected ${want ? 'on' : 'off'}`);
}

// 2 + 3. Launch checks
function run(args, ms) {
    return new Promise((resolve) => {
        const child = spawn(executable, ['--use-mock-keychain', ...args], { stdio: 'ignore' });
        let exited = null;
        child.on('exit', (code, signal) => (exited = { code, signal }));
        setTimeout(() => {
            if (exited) return resolve(exited);
            // Still running: stop the app this script started and wait until it is gone, so it cannot
            // hold the single-instance lock for the next launch.
            child.once('exit', () => resolve(null));
            child.kill();
            setTimeout(() => child.kill('SIGKILL'), 5_000);
        }, ms);
    });
}

const normal = await run([], 10_000);
if (normal)
    failures.push(`app exited on a normal start (code ${normal.code}, signal ${normal.signal})`);

const debugged = await run(['--remote-debugging-port=0'], 10_000);
if (!debugged) failures.push('app kept running with --remote-debugging-port');
else if (debugged.code !== 1) failures.push(`debug-switch exit code ${debugged.code}, expected 1`);

if (failures.length) {
    console.error(`[smoke] ${path.relative(desktop, appPath)} FAILED:\n- ${failures.join('\n- ')}`);
    process.exit(1);
}
console.log(`[smoke] ${path.relative(desktop, appPath)}: fuses ok, starts, refuses debugging`);
