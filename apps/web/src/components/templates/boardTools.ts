import { useStore } from '@/store';

/** A board picture bigger than this (base64 characters) is refused: MCP clients choke on huge images. */
const MAX_IMAGE_CHARS = 8_000_000;

/**
 * The page's side of the desktop MCP tools (PLATFORMS.md §10.2, 2026-12-01): Claude Code / Claude Desktop ask the
 * desktop app, which relays here; the editor answers with its own actions (one undo step per diagram).
 */
export async function answerBoardTool({
    tool,
    args,
}: {
    tool: string;
    args: unknown;
}): Promise<unknown> {
    const st = useStore.getState();
    switch (tool) {
        case 'get_board':
            return st.boardSummary();
        case 'list_pages':
            return {
                open: st.currentPageId,
                pages: st.pages.map((p) => ({ id: p.id, name: p.name })),
            };
        case 'add_diagram':
            return st.addDiagram(args);
        case 'get_board_image': {
            const url = st.exportPageAsDataURL(1, 'png');
            if (!url) throw new Error('The page could not be drawn.');
            const data = url.slice(url.indexOf(',') + 1);
            if (data.length > MAX_IMAGE_CHARS)
                throw new Error('The page is too big to send as a picture.');
            return data;
        }
        default:
            throw new Error(`Unknown tool ${tool}`);
    }
}
