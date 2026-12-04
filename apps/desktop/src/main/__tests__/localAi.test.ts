import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import {
    AI_MODEL,
    AI_ORIGIN,
    createLocalAi,
    ollamaPlaces,
    parseAiRequest,
    startOllama,
    type AiAnswer,
    type LocalAiDeps,
} from '../localAi';

const request = { system: 'fill the form', prompt: 'a tall wizard', schema: { type: 'object' } };
const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), {
        status,
        headers: { 'content-type': 'application/json' },
    });
const answer = (content: string, done_reason = 'stop') =>
    json({ message: { content }, done_reason });
const codeOf = (a: AiAnswer) => (a.ok ? 'ok' : a.error.code);

function setup(o: { up?: boolean; program?: string | null; chat?: () => Promise<Response> } = {}) {
    let up = o.up ?? true;
    const stop = vi.fn();
    const calls: { url: string; init?: RequestInit }[] = [];
    const deps: LocalAiDeps = {
        fetch: vi.fn((url: string, init?: RequestInit) => {
            calls.push({ url, init });
            if (url.endsWith('/api/version'))
                return up ? Promise.resolve(json({})) : Promise.reject(new TypeError('refused'));
            return (o.chat ?? (() => Promise.resolve(answer('{"name":"Merlin"}'))))();
        }),
        find: () => (o.program === undefined ? '/opt/ollama' : o.program),
        start: vi.fn(() => {
            up = true;
            return stop;
        }),
        wait: () => Promise.resolve(),
    };
    return { ai: createLocalAi(deps), deps, calls, stop };
}

describe('local AI request (from the page, so not trusted)', () => {
    it('accepts the three known fields', () => {
        expect(parseAiRequest(request)).toEqual(request);
    });
    it.each([
        ['nothing', null],
        ['a list', []],
        ['an unknown key', { ...request, model: 'other' }],
        ['an address', { ...request, url: 'https://evil.example' }],
        ['no text', { ...request, prompt: '  ' }],
        ['a long text', { ...request, prompt: 'a'.repeat(1001) }],
        ['a long system text', { ...request, system: 'a'.repeat(20_001) }],
        ['a schema that is text', { ...request, schema: 'json' }],
        ['a schema that is a list', { ...request, schema: [] }],
        ['a huge schema', { ...request, schema: { a: 'a'.repeat(60_000) } }],
    ])('refuses %s', (_name, raw) => {
        expect(parseAiRequest(raw)).toBeNull();
    });
});

describe('local AI', () => {
    it('asks the model on this computer, and only there', async () => {
        const { ai, calls, deps } = setup();
        expect(await ai.ask(request)).toEqual({ ok: true, value: '{"name":"Merlin"}' });
        expect(calls.every((c) => c.url.startsWith(`${AI_ORIGIN}/api/`))).toBe(true);
        expect(AI_ORIGIN).toBe('http://127.0.0.1:11434');
        expect(calls.every((c) => c.init?.redirect === 'error')).toBe(true);
        const body = JSON.parse(calls[1]?.init?.body as string) as Record<string, unknown>;
        expect(body).toMatchObject({ model: AI_MODEL, format: request.schema, stream: false });
        expect(deps.start).not.toHaveBeenCalled();
    });

    it('starts Ollama when it is not running, and stops only what it started', async () => {
        const off = setup({ up: false });
        expect(codeOf(await off.ai.ask(request))).toBe('ok');
        expect(off.deps.start).toHaveBeenCalledWith('/opt/ollama');
        off.ai.stop();
        off.ai.stop();
        expect(off.stop).toHaveBeenCalledTimes(1);

        const on = setup();
        await on.ai.ask(request);
        on.ai.stop();
        expect(on.stop).not.toHaveBeenCalled();
    });

    it('says what is wrong: not installed, does not start, no model', async () => {
        expect(codeOf(await setup({ up: false, program: null }).ai.ask(request))).toBe(
            'not-installed',
        );
        const stuck = setup({ up: false });
        (stuck.deps.start as ReturnType<typeof vi.fn>).mockReturnValue(stuck.stop);
        expect(codeOf(await stuck.ai.ask(request))).toBe('not-running');
        expect(stuck.stop).toHaveBeenCalledTimes(1); // the one that never answered is not left behind
        const none = setup({ chat: () => Promise.resolve(json({ error: 'not found' }, 404)) });
        expect(codeOf(await none.ai.ask(request))).toBe('no-model');
    });

    it('gives a typed error for a timeout, a failure, a cut-off and a strange answer', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const code = async (chat: () => Promise<Response>) =>
            codeOf(await setup({ chat }).ai.ask(request));
        expect(await code(() => Promise.reject(new DOMException('x', 'TimeoutError')))).toBe(
            'timeout',
        );
        expect(await code(() => Promise.reject(new Error('reset')))).toBe('failed');
        expect(await code(() => Promise.resolve(json({}, 500)))).toBe('failed');
        expect(await code(() => Promise.resolve(answer('{"na', 'length')))).toBe('failed');
        expect(await code(() => Promise.resolve(json({ message: 5 })))).toBe('failed');
        expect(await code(() => Promise.resolve(answer('a'.repeat(20_001))))).toBe('failed');
        error.mockRestore();
    });

    it('does one request at a time, and refuses a bad one before any call', async () => {
        const { ai, calls } = setup();
        expect(codeOf(await ai.ask({ ...request, url: 'x' }))).toBe('bad-request');
        expect(calls).toHaveLength(0);
        const first = ai.ask(request);
        expect(codeOf(await ai.ask(request))).toBe('busy');
        expect(codeOf(await first)).toBe('ok');
        expect(codeOf(await ai.ask(request))).toBe('ok');
    });
});

describe('finding and starting Ollama', () => {
    it('looks in fixed places only, the newest standalone build before older ones', () => {
        const mac = ollamaPlaces('darwin', '/Users/me', undefined, () => [
            'ollama-0.9.2',
            'ollama-0.40.19',
            'ollama-evil',
            'other',
        ]);
        expect(mac.slice(0, 2)).toEqual([
            '/Applications/Ollama.app/Contents/Resources/ollama',
            '/opt/homebrew/bin/ollama',
        ]);
        expect(mac.slice(-2)).toEqual([
            '/Users/me/.local/opt/ollama-0.40.19/ollama',
            '/Users/me/.local/opt/ollama-0.9.2/ollama',
        ]);
        expect(mac.join()).not.toContain('evil');
        expect(ollamaPlaces('linux', '/home/me', undefined, () => [])).toContain('/usr/bin/ollama');
        expect(ollamaPlaces('win32', 'C:\\me', 'C:\\local', () => [])).toEqual([
            'C:\\local\\Programs\\Ollama\\ollama.exe',
        ]);
        expect(ollamaPlaces('win32', 'C:\\me', undefined, () => [])).toEqual([]);
    });

    it('runs `serve` without a shell, on this computer only, and survives a failed start', () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
        const spawn = vi.fn(() => child);
        const stop = startOllama(spawn as never, '/opt/ollama', { HOME: '/Users/me' });
        const [program, args, options] = spawn.mock.calls[0] as unknown as [
            string,
            string[],
            { env: Record<string, string>; shell?: boolean },
        ];
        expect([program, args]).toEqual(['/opt/ollama', ['serve']]);
        expect(options.shell).toBeFalsy();
        expect(options.env).toMatchObject({ HOME: '/Users/me', OLLAMA_HOST: '127.0.0.1:11434' });
        child.emit('error', new Error('ENOENT'));
        expect(error).toHaveBeenCalled();
        stop();
        expect(child.kill).toHaveBeenCalledTimes(1);
        error.mockRestore();
    });
});
