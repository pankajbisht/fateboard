/** Find and replace: where a query matches, and the edits that replace it. Pure. */
import type { ListChange } from './textList';

export interface FindOptions {
    matchCase?: boolean;
    wholeWord?: boolean;
}

const WORD = /[\p{L}\p{N}_]/u;

/** Start index of every match, left to right, never overlapping. */
export function findMatches(text: string, query: string, o: FindOptions = {}): number[] {
    if (!query) return [];
    const [hay, needle] = o.matchCase
        ? [text, query]
        : [text.toLocaleLowerCase(), query.toLocaleLowerCase()];
    // a letter whose lower case is longer (İ) shifts every place after it: compare as written then
    if (hay.length !== text.length || needle.length !== query.length)
        return findMatches(text, query, { ...o, matchCase: true });
    const out: number[] = [];
    for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) {
        const inWord =
            o.wholeWord &&
            (WORD.test(text[at - 1] ?? '') || WORD.test(text[at + query.length] ?? ''));
        if (!inWord) out.push(at);
    }
    return out;
}

/** The edits for `applyListChange` (text slice): characters around a match keep their own look. */
export const replaceEdits = (at: readonly number[], query: string, by: string): ListChange =>
    ({ passes: [at.map((i) => ({ at: i, remove: query.length, insert: by }))] }) as ListChange;

/** How often the query is in a saved page's JSON (any depth of groups). */
export function countInJson(json: unknown, query: string, o: FindOptions): number {
    const node = json as { text?: unknown; objects?: unknown[] } | null;
    if (!node || typeof node !== 'object') return 0;
    const own = typeof node.text === 'string' ? findMatches(node.text, query, o).length : 0;
    return (node.objects ?? []).reduce<number>((n, child) => n + countInJson(child, query, o), own);
}
