import { timingSafeEqual } from 'node:crypto';

/**
 * The local MCP server's rules (PLATFORMS.md §10.2, 2026-12-01), pure for unit tests. Off until the user turns it
 * on; then it listens on 127.0.0.1 only, every request needs the install's secret key, and requests from web pages
 * are refused (a browser sends an Origin header; MCP clients do not), which also stops DNS-rebinding tricks.
 */
export const MCP_DEFAULT_PORT = 43117;

export interface McpSettings {
    enabled: boolean;
    port: number;
    token: string;
}

export function parseMcpSettings(raw: unknown, newToken: () => string): McpSettings {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<McpSettings>;
    const port =
        typeof r.port === 'number' && Number.isInteger(r.port) && r.port >= 1024 && r.port <= 65535
            ? r.port
            : MCP_DEFAULT_PORT;
    const token =
        typeof r.token === 'string' && /^[a-f0-9]{48}$/.test(r.token) ? r.token : newToken();
    return { enabled: r.enabled === true, port, token };
}

const same = (a: string, b: string) => {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
};

/** Whether a request may reach the MCP server. */
export function isAllowedMcpRequest(
    h: { host?: string; origin?: string; authorization?: string },
    s: Pick<McpSettings, 'port' | 'token'>,
): boolean {
    if (h.origin) return false; // a web page
    const hosts = [`127.0.0.1:${s.port}`, `localhost:${s.port}`];
    if (!h.host || !hosts.includes(h.host)) return false;
    return !!h.authorization && same(h.authorization, `Bearer ${s.token}`);
}

/** What the user pastes into Claude Code to connect. */
export const claudeCodeCommand = (s: Pick<McpSettings, 'port' | 'token'>) =>
    `claude mcp add --transport http fateboard http://127.0.0.1:${s.port}/mcp --header "Authorization: Bearer ${s.token}"`;

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
    type: 'object' as const,
    properties,
    required,
    additionalProperties: false,
});

/** The tools (the page does the work through the bridge). */
export const MCP_TOOLS = [
    {
        name: 'get_board',
        description:
            'The open Fateboard page: its size and every object (type, bounding box in page px, text). Use it before adding to the page.',
        inputSchema: obj({}),
    },
    {
        name: 'list_pages',
        description: 'The pages of the open Fateboard project, in order, and which one is open.',
        inputSchema: obj({}),
    },
    {
        name: 'add_diagram',
        description:
            'Draws a diagram on the open page as labelled shapes joined by connectors (one undo step). Nodes without x / y are laid out top-down (or left-right) automatically.',
        inputSchema: obj(
            {
                nodes: {
                    type: 'array',
                    maxItems: 200,
                    items: obj(
                        {
                            id: { type: 'string' },
                            text: { type: 'string' },
                            shape: {
                                type: 'string',
                                enum: [
                                    'box',
                                    'rounded',
                                    'ellipse',
                                    'diamond',
                                    'hexagon',
                                    'pill',
                                    'note',
                                ],
                            },
                            x: { type: 'number', description: 'centre, page px' },
                            y: { type: 'number', description: 'centre, page px' },
                            width: { type: 'number' },
                            height: { type: 'number' },
                            color: { type: 'string', description: 'fill, #rrggbb' },
                        },
                        ['id', 'text'],
                    ),
                },
                edges: {
                    type: 'array',
                    maxItems: 400,
                    items: obj(
                        {
                            from: { type: 'string' },
                            to: { type: 'string' },
                            style: { type: 'string', enum: ['straight', 'elbow', 'curved'] },
                        },
                        ['from', 'to'],
                    ),
                },
                direction: { type: 'string', enum: ['down', 'right'] },
            },
            ['nodes'],
        ),
    },
    {
        name: 'get_board_image',
        description: 'A PNG picture of the open page, to check what it looks like.',
        inputSchema: obj({}),
    },
] as const;

export type McpToolName = (typeof MCP_TOOLS)[number]['name'];
export const isMcpTool = (name: string): name is McpToolName =>
    MCP_TOOLS.some((t) => t.name === name);
