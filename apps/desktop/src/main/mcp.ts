import {
    createServer,
    type IncomingMessage,
    type Server as HttpServer,
    type ServerResponse,
} from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { isAllowedMcpRequest, isMcpTool, MCP_TOOLS, type McpSettings } from './mcpPolicy';

/**
 * Local MCP server (PLATFORMS.md §10.2, 2026-12-01): Claude Code / Claude Desktop list and call the tools; each call
 * is relayed to the editor page (`ask`), which builds the diagram with its own code. Stateless Streamable HTTP
 * (a new server + transport per request), 127.0.0.1 only, secret key + no-Origin rule (mcpPolicy.ts).
 */
export type AskPage = (tool: string, args: unknown) => Promise<unknown>;

const MAX_BODY = 2 * 1024 * 1024;

function readBody(req: IncomingMessage): Promise<unknown> {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => {
            size += c.length;
            if (size > MAX_BODY) {
                reject(new Error('too large'));
                req.destroy();
            } else chunks.push(c);
        });
        req.on('end', () => {
            try {
                resolve(
                    chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined,
                );
            } catch (error) {
                reject(error instanceof Error ? error : new Error(String(error)));
            }
        });
        req.on('error', reject);
    });
}

function mcpServer(ask: AskPage): Server {
    const server = new Server(
        { name: 'fateboard', version: '1.0.0' },
        { capabilities: { tools: {} } },
    );
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [...MCP_TOOLS] }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
        const { name, arguments: args } = request.params;
        if (!isMcpTool(name))
            return { isError: true, content: [{ type: 'text', text: `Unknown tool ${name}` }] };
        try {
            const value = await ask(name, args ?? {});
            if (name === 'get_board_image' && typeof value === 'string')
                return { content: [{ type: 'image', data: value, mimeType: 'image/png' }] };
            return { content: [{ type: 'text', text: JSON.stringify(value) }] };
        } catch (error) {
            return {
                isError: true,
                content: [
                    { type: 'text', text: error instanceof Error ? error.message : String(error) },
                ],
            };
        }
    });
    return server;
}

/** Starts listening; resolves to the stop function. Rejects when the port is taken. */
export function startMcpServer(settings: McpSettings, ask: AskPage): Promise<() => Promise<void>> {
    const http: HttpServer = createServer((req: IncomingMessage, res: ServerResponse) => {
        void (async () => {
            const ok = isAllowedMcpRequest(
                {
                    host: req.headers.host,
                    origin: req.headers.origin,
                    authorization: req.headers.authorization,
                },
                settings,
            );
            if (!ok || (req.url ?? '').split('?')[0] !== '/mcp') {
                res.writeHead(ok ? 404 : 403).end();
                return;
            }
            if (req.method !== 'POST') {
                res.writeHead(405, { Allow: 'POST' }).end(); // stateless: no server-sent stream
                return;
            }
            try {
                const body = await readBody(req);
                const server = mcpServer(ask);
                const transport = new StreamableHTTPServerTransport({
                    sessionIdGenerator: undefined,
                });
                res.on('close', () => {
                    void transport.close();
                    void server.close();
                });
                await server.connect(transport);
                await transport.handleRequest(req, res, body);
            } catch (error) {
                console.error('[desktop] MCP request failed', error);
                if (!res.headersSent) res.writeHead(400).end();
            }
        })();
    });
    return new Promise((resolve, reject) => {
        http.once('error', reject);
        http.listen(settings.port, '127.0.0.1', () => {
            http.off('error', reject);
            resolve(() => new Promise<void>((done) => http.close(() => done())));
        });
    });
}
