/**
 * Lists in plain text (2026-12-02), pure. A list line starts with its marker, so a list looks the same in every
 * text (text box, sticky note, table cell), in exports and in older versions of the app:
 *   bullet `• ` / `◦ ` / `▪ ` (by level) · number `1. ` · checklist `☐ ` / `☑ ` · four spaces per level before it.
 * Changes are `passes` of edits instead of a new string, so the caller can keep per-character styles.
 */
export type ListKind = 'bullet' | 'number' | 'check';
export type TextEdit = { at: number; remove: number; insert: string };
export type ListChange = { passes: TextEdit[][]; caret?: number };

const INDENT = '    ';
const MAX_LEVEL = 4;
const BULLETS = ['•', '◦', '▪'];
const PREFIX = /^((?: {4})*)([•◦▪☐☑]|\d{1,3}\.) /;

type Line = {
    start: number;
    text: string;
    level: number;
    kind: ListKind | null;
    prefix: number;
    /** a ticked checklist item: read from the marker, not from the words (BUG-293) */
    done?: boolean;
};

const readLine = (text: string, start: number): Line => {
    const m = PREFIX.exec(text);
    if (!m) return { start, text, level: 0, kind: null, prefix: 0 };
    const mark = m[2]!;
    const kind = BULLETS.includes(mark) ? 'bullet' : /\d/.test(mark) ? 'number' : 'check';
    const level = m[1]!.length / INDENT.length;
    return { start, text, level, kind, prefix: m[0].length, done: mark === '☑' };
};

const readLines = (text: string): Line[] => {
    let at = 0;
    return text.split('\n').map((t) => {
        const line = readLine(t, at);
        at += t.length + 1;
        return line;
    });
};

const prefixOf = (kind: ListKind, level: number, n = 1, done = false) =>
    INDENT.repeat(level) +
    (kind === 'bullet'
        ? BULLETS[level % BULLETS.length]
        : kind === 'number'
          ? `${n}.`
          : done
            ? '☑'
            : '☐') +
    ' ';

/** Edits are in the order of the text and never overlap. */
export const applyEdits = (text: string, edits: TextEdit[]): string =>
    [...edits]
        .reverse()
        .reduce((t, e) => t.slice(0, e.at) + e.insert + t.slice(e.at + e.remove), text);

/** Where a caret ends up after the edits (a caret inside replaced text goes behind it). */
export const moveCaret = (caret: number, edits: TextEdit[]): number => {
    let shift = 0;
    for (const e of edits) {
        if (e.at + e.remove <= caret) shift += e.insert.length - e.remove;
        else if (e.at < caret) return e.at + shift + e.insert.length;
    }
    return caret + shift;
};

/** Numbers follow the item before them on the same level; the first one keeps its own. */
const renumber = (text: string): TextEdit[] => {
    const edits: TextEdit[] = [];
    let counts: (number | undefined)[] = [];
    for (const l of readLines(text)) {
        if (!l.kind) {
            counts = [];
            continue;
        }
        counts.length = Math.min(counts.length, l.level + 1);
        if (l.kind !== 'number') {
            counts[l.level] = undefined;
            continue;
        }
        const indent = l.level * INDENT.length;
        const own = l.text.slice(indent, l.prefix - 2);
        const before = counts[l.level];
        const n = before === undefined ? Number(own) : before + 1;
        counts[l.level] = n;
        if (String(n) !== own)
            edits.push({ at: l.start + indent, remove: own.length, insert: String(n) });
    }
    return edits;
};

const withNumbers = (text: string, edits: TextEdit[], caret?: number): ListChange => {
    const numbers = renumber(applyEdits(text, edits));
    return {
        passes: numbers.length ? [edits, numbers] : [edits],
        ...(caret === undefined ? {} : { caret: moveCaret(caret, numbers) }),
    };
};

export const applyChange = (text: string, change: ListChange): string =>
    change.passes.reduce(applyEdits, text);

const linesIn = (text: string, from: number, to: number) =>
    readLines(text).filter((l) => l.start <= to && l.start + l.text.length >= from);

/** The list kind of the lines from `from` to `to` (string indexes); null when they differ or are plain. */
export function listKindAt(text: string, from = 0, to = text.length): ListKind | null {
    const lines = linesIn(text, from, to);
    const kinds = new Set(
        lines.filter((l) => l.text.trim() || lines.length === 1).map((l) => l.kind),
    );
    return kinds.size === 1 ? [...kinds][0]! : null;
}

/** Turn the lines into a list of this kind, or back into plain lines when they already are one. */
export function toggleList(text: string, kind: ListKind, from = 0, to = text.length): ListChange {
    const off = listKindAt(text, from, to) === kind;
    const lines = linesIn(text, from, to);
    const edits = lines
        .filter((l) => l.text.trim() || lines.length === 1) // blank lines between items stay blank
        .map((l) => ({
            at: l.start,
            remove: l.prefix,
            insert: off ? '' : prefixOf(kind, l.level, 1, l.done),
        }));
    return withNumbers(text, edits);
}

const reindent = (l: Line, level: number): TextEdit => ({
    at: l.start,
    remove: l.prefix,
    insert: prefixOf(l.kind!, level, 1, l.done),
});

/** Tab / Shift + Tab on list lines; null when there is nothing to do. */
export function indentList(text: string, from: number, to: number, by: 1 | -1): ListChange | null {
    const edits = linesIn(text, from, to)
        .filter((l) => l.kind && l.level + by >= 0 && l.level + by <= MAX_LEVEL)
        .map((l) => reindent(l, l.level + by));
    return edits.length ? withNumbers(text, edits) : null;
}

type Key = Pick<
    KeyboardEvent,
    'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey' | 'isComposing'
>;

/**
 * What a key does to a list, instead of its normal action; null = the key is not ours.
 * Enter: next item (an empty item: one level out, then plain). Tab / Shift + Tab: level. Space after a leading
 * `-`, `*` or `[]`: starts a list. `start` / `end`: the selection (string indexes).
 */
export function listKey(e: Key, text: string, start: number, end: number): ListChange | null {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return null;
    const line = readLines(text).find((l) => start <= l.start + l.text.length)!;
    if (e.key === 'Tab') {
        const inList = linesIn(text, start, end).some((l) => l.kind);
        if (!inList) return null;
        return indentList(text, start, end, e.shiftKey ? -1 : 1) ?? { passes: [] }; // stay in the text
    }
    if (e.key === ' ' && start === end) {
        const typed = text.slice(line.start, start);
        const kind = /^[-*]$/.test(typed) ? 'bullet' : /^\[ ?\]$/.test(typed) ? 'check' : null;
        if (!kind) return null;
        const insert = prefixOf(kind, 0);
        return {
            passes: [[{ at: line.start, remove: typed.length, insert }]],
            caret: line.start + insert.length,
        };
    }
    if (e.key !== 'Enter' || e.shiftKey || !line.kind || start < line.start + line.prefix)
        return null;
    if (start === end && line.text.length === line.prefix) {
        const edit = line.level
            ? reindent(line, line.level - 1)
            : { at: line.start, remove: line.prefix, insert: '' };
        return withNumbers(text, [edit], line.start + edit.insert.length);
    }
    const insert = `\n${prefixOf(line.kind, line.level)}`;
    return withNumbers(text, [{ at: start, remove: end - start, insert }], start + insert.length);
}

/** Tick / untick the checklist box at `index`; null when there is none. */
export function toggleCheck(text: string, index: number): ListChange | null {
    const line = readLines(text).find((l) => index <= l.start + l.text.length);
    if (line?.kind !== 'check' || index !== line.start + line.prefix - 2) return null;
    return { passes: [[{ at: index, remove: 1, insert: text[index] === '☑' ? '☐' : '☑' }]] };
}
