import path from 'node:path';
import type { spawn as nodeSpawn } from 'node:child_process';

/**
 * Local AI (2026-12-03): the page sends a text and the form to fill in (a JSON schema), a model on this computer
 * answers through Ollama. The address, the model and the program are fixed here: the page cannot choose them, and
 * the page's own CSP stays closed. Ollama is started when needed and stopped on quit, if this app started it.
 */
export const AI_ORIGIN = 'http://127.0.0.1:11434';
export const AI_MODEL = 'qwen3.5:4b';

const MAX_PROMPT = 1000;
const MAX_SYSTEM = 20_000;
const MAX_SCHEMA = 50_000;
const MAX_ANSWER = 20_000;
const ANSWER_TIMEOUT_MS = 180_000;
const PING_TIMEOUT_MS = 1500;
const START_TRIES = 40;
const START_WAIT_MS = 250;

export interface AiRequest {
    system: string;
    prompt: string;
    schema: Record<string, unknown>;
}

const MESSAGES = {
    'bad-request': 'That text cannot be used. Keep it under 1000 letters.',
    busy: 'The local AI is still working on the last one.',
    'not-installed': 'Ollama is not installed on this computer. Get it from ollama.com.',
    'not-running': 'Ollama did not start. Try again, or start it yourself.',
    'no-model': `The AI model is missing. In a terminal run: ollama pull ${AI_MODEL}`,
    timeout: 'The local AI took too long. Close some apps to free memory and try again.',
    failed: 'The local AI could not answer. Try again.',
} as const;
export type AiErrorCode = keyof typeof MESSAGES;
export type AiAnswer =
    { ok: true; value: string } | { ok: false; error: { code: AiErrorCode; message: string } };

const fail = (code: AiErrorCode): AiAnswer => ({
    ok: false,
    error: { code, message: MESSAGES[code] },
});

const isText = (v: unknown, max: number): v is string =>
    typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** The request, or null: exactly the three known fields, each with its size limit. */
export function parseAiRequest(raw: unknown): AiRequest | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const { system, prompt, schema, ...unknown } = raw as Record<string, unknown>;
    if (Object.keys(unknown).length) return null;
    if (!isText(system, MAX_SYSTEM) || !isText(prompt, MAX_PROMPT)) return null;
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return null;
    if (JSON.stringify(schema).length > MAX_SCHEMA) return null;
    return { system, prompt, schema: schema as Record<string, unknown> };
}

export interface LocalAiDeps {
    fetch: (url: string, init?: RequestInit) => Promise<Response>;
    /** the Ollama program on this computer, if any */
    find: () => string | null;
    /** starts it; returns how to stop it */
    start: (program: string) => () => void;
    wait: (ms: number) => Promise<void>;
}

export function createLocalAi(d: LocalAiDeps) {
    let busy = false;
    let stopServer: (() => void) | null = null;
    const stop = () => {
        stopServer?.();
        stopServer = null;
    };

    const running = async () => {
        try {
            const r = await d.fetch(`${AI_ORIGIN}/api/version`, {
                redirect: 'error',
                signal: AbortSignal.timeout(PING_TIMEOUT_MS),
            });
            return r.ok;
        } catch {
            return false;
        }
    };

    /** Null when Ollama answers, else what is wrong. */
    const ensureRunning = async (): Promise<AiErrorCode | null> => {
        if (await running()) return null;
        stop(); // one we started that stopped answering
        const program = d.find();
        if (!program) return 'not-installed';
        stopServer = d.start(program);
        for (let i = 0; i < START_TRIES; i++) {
            await d.wait(START_WAIT_MS);
            if (await running()) return null;
        }
        stop();
        return 'not-running';
    };

    const chat = async (req: AiRequest): Promise<AiAnswer> => {
        const r = await d.fetch(`${AI_ORIGIN}/api/chat`, {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
            body: JSON.stringify({
                model: AI_MODEL,
                stream: false,
                think: false,
                format: req.schema,
                keep_alive: '2m',
                options: { temperature: 0.3, num_ctx: 8192, num_predict: 900 },
                messages: [
                    { role: 'system', content: req.system },
                    { role: 'user', content: req.prompt },
                ],
            }),
        });
        if (r.status === 404) return fail('no-model');
        if (!r.ok) return fail('failed');
        const body = (await r.json()) as {
            message?: { content?: unknown };
            done_reason?: unknown;
        } | null;
        const text = body?.message?.content;
        // 'length': cut off before the form was complete
        if (body?.done_reason === 'length' || !isText(text, MAX_ANSWER)) return fail('failed');
        return { ok: true, value: text };
    };

    return {
        /** One request at a time (the model needs most of a small computer's memory). Never throws. */
        ask: async (raw: unknown): Promise<AiAnswer> => {
            const req = parseAiRequest(raw);
            if (!req) return fail('bad-request');
            if (busy) return fail('busy');
            busy = true;
            try {
                const problem = await ensureRunning();
                return problem ? fail(problem) : await chat(req);
            } catch (error) {
                if ((error as Error | null)?.name === 'TimeoutError') return fail('timeout');
                console.error('[desktop] local AI', error);
                return fail('failed');
            } finally {
                busy = false;
            }
        },
        /** On quit: stops Ollama only if this app started it. */
        stop,
    };
}

const newestFirst = (a: string, b: string) => b.localeCompare(a, 'en', { numeric: true });

/** Where Ollama's own installers (and its standalone build in `~/.local/opt`) put the program. Never from PATH. */
export function ollamaPlaces(
    os: string,
    home: string,
    localAppData: string | undefined,
    list: (dir: string) => string[],
): string[] {
    if (os === 'win32')
        return localAppData
            ? [path.win32.join(localAppData, 'Programs', 'Ollama', 'ollama.exe')]
            : [];
    const own = path.posix.join(home, '.local', 'opt');
    const builds = list(own)
        .filter((name) => /^ollama-\d+\.\d+\.\d+$/.test(name))
        .sort(newestFirst)
        .map((name) => path.posix.join(own, name, 'ollama'));
    return [
        ...(os === 'darwin'
            ? ['/Applications/Ollama.app/Contents/Resources/ollama', '/opt/homebrew/bin/ollama']
            : ['/usr/bin/ollama']),
        '/usr/local/bin/ollama',
        ...builds,
    ];
}

/** `ollama serve`, no shell, this computer only, with settings for 16 GB. Returns how to stop it. */
export function startOllama(
    spawn: typeof nodeSpawn,
    program: string,
    env: NodeJS.ProcessEnv,
): () => void {
    const child = spawn(program, ['serve'], {
        stdio: 'ignore',
        windowsHide: true,
        env: {
            ...env,
            OLLAMA_HOST: '127.0.0.1:11434',
            OLLAMA_MAX_LOADED_MODELS: '1',
            OLLAMA_NUM_PARALLEL: '1',
            OLLAMA_FLASH_ATTENTION: '1',
            OLLAMA_KV_CACHE_TYPE: 'q8_0',
        },
    });
    child.on('error', (error) => console.error('[desktop] Ollama did not start', error));
    return () => void child.kill();
}
