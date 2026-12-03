/**
 * Lists and character formatting on Fabric texts (2026-12-02). The list rules are `lib/text/textList`; here they are
 * applied edit by edit, so bold words and colours stay where they are. No store import (BUG-048).
 */
import * as fabric from 'fabric';
import {
    listKey,
    listKindAt,
    moveCaret,
    toggleCheck,
    toggleList,
    type ListChange,
    type ListKind,
} from '@/lib/text/textList';

export type TextScript = 'super' | 'sub';

/** Size and baseline shift of a raised / lowered character, as shares of its normal size (Fabric's values). */
const SCRIPT = { super: { size: 0.6, shift: -0.35 }, sub: { size: 0.6, shift: 0.11 } } as const;

const isVertical = (t: fabric.IText) => !!(t as { verticalText?: boolean }).verticalText;

/** The highlighted characters while typing, else null. */
const rangeOf = (t: fabric.IText): [number, number] | null =>
    t.isEditing && t.selectionEnd > t.selectionStart ? [t.selectionStart, t.selectionEnd] : null;

export function applyListChange(t: fabric.IText, change: ListChange) {
    for (const edits of change.passes)
        for (const e of [...edits].reverse()) {
            const at = t.fromStringToGraphemeSelection(e.at, e.at + e.remove, t.text);
            if (e.remove) t.removeChars(at.selectionStart, at.selectionEnd);
            if (e.insert) t.insertChars(e.insert, undefined, at.selectionStart);
        }
}

/** Put the caret at a string index (typing only) and tell the hidden textarea about the new text. */
const syncTyping = (t: fabric.IText, from: number, to: number) => {
    if (!t.isEditing) return;
    const sel = t.fromStringToGraphemeSelection(from, to, t.text);
    t.selectionStart = sel.selectionStart;
    t.selectionEnd = sel.selectionEnd;
    if (t.hiddenTextarea) t.hiddenTextarea.value = t.text; // Fabric only moves the selection there
    t._updateTextarea();
};

const stringSelection = (t: fabric.IText) =>
    t.fromGraphemeToStringSelection(t.selectionStart, t.selectionEnd, t._text);

/** The list kind of a text: the lines of the selection while typing, else all of it. */
export function listKindOf(t: fabric.IText): ListKind | null {
    if (!t.isEditing) return listKindAt(t.text ?? '');
    const s = stringSelection(t);
    return listKindAt(t.text, s.selectionStart, s.selectionEnd);
}

export function toggleTextListOn(t: fabric.IText, kind: ListKind): boolean {
    if (isVertical(t)) return false;
    if (!t.isEditing) {
        applyListChange(t, toggleList(t.text, kind));
        return true;
    }
    const s = stringSelection(t);
    const change = toggleList(t.text, kind, s.selectionStart, s.selectionEnd);
    const move = (i: number) => change.passes.reduce(moveCaret, i);
    applyListChange(t, change);
    syncTyping(t, move(s.selectionStart), move(s.selectionEnd));
    return true;
}

/** The script of the first highlighted character. */
export function scriptOf(t: fabric.IText): TextScript | null {
    const range = rangeOf(t);
    const shift = range ? Number(t.getStyleAtPosition(range[0]).deltaY) || 0 : 0;
    return shift < 0 ? 'super' : shift > 0 ? 'sub' : null;
}

const setScript = (t: fabric.IText, i: number, script: TextScript | null, base: number) =>
    t.setSelectionStyles(
        script
            ? { fontSize: base * SCRIPT[script].size, deltaY: base * SCRIPT[script].shift }
            : { fontSize: base, deltaY: 0 },
        i,
        i + 1,
    );

/** Raise / lower the highlighted characters, or put them back (`null`). False without a highlight. */
export function setTextScriptOn(t: fabric.IText, script: TextScript | null): boolean {
    const range = rangeOf(t);
    if (!range) return false;
    for (let i = range[0]; i < range[1]; i++) {
        const s = t.getStyleAtPosition(i);
        const size = s.fontSize ?? t.fontSize;
        setScript(t, i, script, s.deltaY ? size / SCRIPT.super.size : size);
    }
    return true;
}

/** A new size for the whole text: raised and lowered characters keep their place and their share of it. */
export function keepScripts(t: fabric.FabricText, change: () => void) {
    const found: [number, TextScript][] = [];
    if (Object.keys(t.styles ?? {}).length)
        for (let i = 0; i < t._text.length; i++) {
            const shift = Number(t.getStyleAtPosition(i).deltaY) || 0;
            if (shift) found.push([i, shift < 0 ? 'super' : 'sub']);
        }
    change();
    found.forEach(([i, script]) => setScript(t as fabric.IText, i, script, t.fontSize));
}

const PLAIN = {
    fontWeight: 'normal',
    fontStyle: 'normal',
    underline: false,
    overline: false,
    linethrough: false,
    textBackgroundColor: '',
} as const;

/** Back to plain characters: the highlighted ones, else the whole text (its font, size and colour stay). */
export function clearTextStyleOn(t: fabric.IText) {
    const range = rangeOf(t);
    if (!range) {
        t.styles = {};
        t.set(PLAIN);
        return;
    }
    const { fontFamily, fontSize, fill } = t;
    t.setSelectionStyles({ ...PLAIN, fontFamily, fontSize, fill, deltaY: 0 }, ...range);
}

/* ── Keys and clicks on the board ─────────────────────────────────────────────────────────────────── */

/** Enter / Tab / Space in lists while typing in a text box. The listener goes with Fabric's hidden textarea. */
function bindListKeys(canvas: fabric.Canvas): () => void {
    return canvas.on('text:editing:entered', ({ target: t }) => {
        t.hiddenTextarea?.addEventListener(
            'keydown',
            (e) => {
                if (isVertical(t)) return;
                const s = stringSelection(t);
                const change = listKey(e, t.text, s.selectionStart, s.selectionEnd);
                if (!change) return;
                e.preventDefault();
                e.stopImmediatePropagation(); // Fabric ends the typing on Tab
                if (!change.passes.length) return;
                const move = (i: number) => change.passes.reduce(moveCaret, i);
                applyListChange(t, change);
                syncTyping(
                    t,
                    change.caret ?? move(s.selectionStart),
                    change.caret ?? move(s.selectionEnd),
                );
                t.fire('changed');
                canvas.fire('text:changed', { target: t });
                canvas.requestRenderAll();
            },
            true,
        );
    });
}

/** The character (grapheme index) drawn at a scene point, or -1. */
export function charIndexAt(t: fabric.IText, scene: fabric.Point): number {
    const p = scene.transform(fabric.util.invertTransform(t.calcTransformMatrix()));
    const x = p.x + t.width / 2;
    let y = p.y + t.height / 2;
    let index = 0;
    for (let line = 0; line < t._textLines.length && y >= 0; line++) {
        const height = t.getHeightOfLine(line);
        if (y < height) {
            const left = x - t._getLineLeftOffset(line);
            const at = t._textLines[line]!.findIndex((_, i) => {
                const b = t.__charBounds[line]?.[i];
                return !!b && left >= b.left && left < b.left + b.width;
            });
            return at < 0 ? -1 : index + at;
        }
        y -= height;
        index += t._textLines[line]!.length + t.missingNewlineOffset(line);
    }
    return -1;
}

type Holder = fabric.FabricObject & { _locked?: boolean; getObjects?: () => fabric.FabricObject[] };

/** A click on a checklist box ticks it (text boxes, sticky notes, table cells); it does not start the typing. */
function bindCheckClicks(
    canvas: fabric.Canvas,
    deps: { active: () => boolean; onCheck: () => void },
): () => void {
    return canvas.on('mouse:up', ({ e, target, isClick, scenePoint }) => {
        const holder = target as Holder | undefined;
        if (!isClick || (e as MouseEvent).button || !holder || holder._locked || !deps.active())
            return;
        const texts = [holder, ...(holder.getObjects?.() ?? [])]
            .filter((o) => o instanceof fabric.Textbox)
            .map((o) => o as unknown as fabric.IText)
            .filter((t) => !isVertical(t));
        for (const t of texts) {
            const i = charIndexAt(t, scenePoint);
            if (i < 0) continue;
            const at = t.fromGraphemeToStringSelection(i, i, t._text).selectionStart;
            const change = toggleCheck(t.text, at);
            if (!change) return;
            const caret = stringSelection(t).selectionStart;
            applyListChange(t, change);
            syncTyping(t, caret, caret);
            if (!t.isEditing) (t as unknown as { selected: boolean }).selected = false;
            holder.set('dirty', true);
            canvas.requestRenderAll();
            deps.onCheck();
            return;
        }
    });
}

export function bindTextLists(
    canvas: fabric.Canvas,
    deps: { active: () => boolean; onCheck: () => void },
): () => void {
    const offs = [bindListKeys(canvas), bindCheckClicks(canvas, deps)];
    return () => offs.forEach((off) => off());
}
