import { describe, expect, it } from 'vitest';
import {
    MCP_DEFAULT_PORT,
    MCP_TOOLS,
    claudeCodeCommand,
    isAllowedMcpRequest,
    isMcpTool,
    parseMcpSettings,
} from '../mcpPolicy';

const token = 'ab'.repeat(24);
const s = { port: 43191, token };
const ok = { host: '127.0.0.1:43191', authorization: `Bearer ${token}` };

describe('MCP policy', () => {
    it('is off by default with a fresh key and the default port', () => {
        const settings = parseMcpSettings(undefined, () => 'cd'.repeat(24));
        expect(settings).toEqual({
            enabled: false,
            port: MCP_DEFAULT_PORT,
            token: 'cd'.repeat(24),
        });
    });

    it('keeps a valid saved setting and replaces a bad key or port', () => {
        expect(parseMcpSettings({ enabled: true, port: 50000, token }, () => 'x')).toEqual({
            enabled: true,
            port: 50000,
            token,
        });
        const bad = parseMcpSettings({ enabled: 'yes', port: 80, token: 'short' }, () =>
            'ef'.repeat(24),
        );
        expect(bad).toEqual({ enabled: false, port: MCP_DEFAULT_PORT, token: 'ef'.repeat(24) });
    });

    it('allows the local client with the key', () => {
        expect(isAllowedMcpRequest(ok, s)).toBe(true);
        expect(isAllowedMcpRequest({ ...ok, host: 'localhost:43191' }, s)).toBe(true);
    });

    it('refuses a wrong or missing key, another host, and any web page (Origin)', () => {
        expect(isAllowedMcpRequest({ ...ok, authorization: 'Bearer nope' }, s)).toBe(false);
        expect(isAllowedMcpRequest({ host: ok.host }, s)).toBe(false);
        expect(isAllowedMcpRequest({ ...ok, host: 'evil.example:43191' }, s)).toBe(false);
        expect(isAllowedMcpRequest({ ...ok, host: '127.0.0.1:1234' }, s)).toBe(false);
        expect(isAllowedMcpRequest({ ...ok, origin: 'https://evil.example' }, s)).toBe(false);
    });

    it('tells the user how to connect Claude Code', () => {
        expect(claudeCodeCommand(s)).toBe(
            `claude mcp add --transport http fateboard http://127.0.0.1:43191/mcp --header "Authorization: Bearer ${token}"`,
        );
    });

    it('lists four tools with object schemas', () => {
        expect(MCP_TOOLS.map((t) => t.name)).toEqual([
            'get_board',
            'list_pages',
            'add_diagram',
            'get_board_image',
        ]);
        for (const t of MCP_TOOLS) expect(t.inputSchema.type).toBe('object');
        expect(isMcpTool('add_diagram')).toBe(true);
        expect(isMcpTool('rm_rf')).toBe(false);
    });
});
