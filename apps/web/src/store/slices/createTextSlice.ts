import * as fabric from 'fabric';
import { creationScaleOf } from '@/lib/canvas/creationScale';
import type { SliceCreator } from '../types';
import { fontFamilyConfig } from '@/components/config/fontfamily.config';
import { wirePlaceholderBehavior } from './colorSystemFixes';
import { textTargets } from '@/lib/textTargets';
import { attachTextTool } from './text/textTool';
import { createTextEdits, type TextEditActions } from './text/textEdits';
import { bindTextLists, keepScripts } from './text/textFormat';
import { cellAt, isTable } from '@/lib/table/tableGroup';

type TextInput = {
    text?: string;
    fontSize?: number;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    fontFamily?: string;
    width?: number;
    textColor?: string;
    placeholderColor?: string;
    /**
     * Scene point the text starts at (Text tool): an empty box to type in, removed when left empty.
     * Without it: a placeholder in the middle of the view.
     */
    at?: { x: number; y: number };
    /** Box width in scene px (dragged with the Text tool), used as given; `at` is then its top-left corner. */
    boxWidth?: number;
};

export type TextCase = 'upper' | 'lower' | 'title';

const CENTERED = { originX: 'center', originY: 'center' } as const;

/** Props Fabric can store per character (`styles`); everything else is box-level only. */
const CHAR_PROPS = new Set([
    'fill',
    'stroke',
    'strokeWidth',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'underline',
    'overline',
    'linethrough',
    'textBackgroundColor',
    'deltaY',
]);

/** A text object (Text / IText / Textbox). Editing fields exist on IText and Textbox only. */
type TextObject = fabric.FabricText &
    Partial<Pick<fabric.IText, 'isEditing' | 'selectionStart' | 'selectionEnd'>>;

const toCase = (text: string, mode: TextCase) =>
    mode === 'upper'
        ? text.toUpperCase()
        : mode === 'lower'
          ? text.toLowerCase()
          : text
                .toLowerCase()
                .replace(/(^|[\s\-_/(])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());

/** Web fonts load on demand: measure again once the face is ready, or line breaks come out wrong. */
function remeasureWhenLoaded(
    objs: TextObject[],
    family: string,
    canvas: { requestRenderAll: () => void },
    after?: () => void,
) {
    const fonts: Pick<FontFaceSet, 'load'> | undefined =
        typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fonts?.load) return;
    fonts
        // a stored value can be a list ("'Inter', Arial, sans-serif"): load its first family
        .load(`16px "${family.split(',')[0].replace(/['"]/g, '').trim()}"`)
        .then(() => {
            // widths measured with the fallback face are cached under this family: drop them (BUG-237, P8)
            fabric.cache.clearFontCache(family.split(',')[0].replace(/['"]/g, '').trim());
            objs.forEach((o) => {
                o.initDimensions();
                o.setCoords();
            });
            after?.(); // e.g. re-fit text shapes to the real glyph widths
            canvas.requestRenderAll();
        })
        .catch(() => {
            /* font unavailable: Fabric keeps the fallback face */
        });
}

export interface TextSlice extends TextEditActions {
    fonts: { label: string; value: string }[];
    fontSize: number;
    bgColor: string;
    hasShadow: boolean;
    shadowColor: string;
    fontFamily: string;
    isBold: boolean;
    isItalic: boolean;
    isUnderline: boolean;
    charSpacing: number;
    lineHeight: number;
    strokeColor: string;
    textAlign: string;

    setBgColor: (val: string) => void;
    setFontSize: (val: number) => void;
    setHasShadow: (val: boolean) => void;
    setShadowColor: (val: string) => void;
    setFontFamily: (val: string) => void;
    setIsBold: (val: boolean) => void;
    setIsItalic: (val: boolean) => void;
    setIsUnderline: (val: boolean) => void;
    setCharSpacing: (val: number) => void;
    setLineHeight: (val: number) => void;
    setStrokeColor: (val: string) => void;
    setTextAlign: (val: string) => void;
    /**
     * Style the selected text. While typing with characters selected, character-level props apply
     * to those characters only. `history: false` previews without an undo step (slider drag);
     * commit with a final call that records history.
     */
    updateText: (props: Record<string, unknown>, opts?: { history?: boolean }) => void;
    /** Change the letter case of the selected text boxes. */
    setTextCase: (mode: TextCase) => void;
    addText: (textObj?: TextInput) => void;
}

/*
 * NOTE: the setters below only update the STORE (they never touch the canvas).
 * Apply to the canvas with updateText(...) for text properties, and with
 * handleColorChange / setFill / setStroke for colors. `strokeWidth` belongs to the shape-style
 * slice and the brush owns `color` / `fillColor` (BUG-002: one owner per key).
 */
export const createTextSlice: SliceCreator<TextSlice> = (set, get, store) => {
    /** Ends the history pause of a text being typed for the first time (one step: the finished text). */
    let endDraft: (() => void) | null = null;
    let detachTool: (() => void) | null = null;
    let unbindLists: (() => void) | null = null;
    const { refitHolders, actions } = createTextEdits(get);

    store?.subscribe?.((s, prev) => {
        if (s.canvas === prev.canvas && s.activeTool === prev.activeTool) return;
        if (s.canvas !== prev.canvas) {
            endDraft?.(); // the board closed while typing
            unbindLists?.();
            unbindLists = s.canvas
                ? bindTextLists(s.canvas, {
                      active: () => get().activeTool === 'select',
                      onCheck: () => get().saveState?.(),
                  })
                : null;
        }
        detachTool?.();
        detachTool = null;
        if (!s.canvas || s.activeTool !== 'text') return;
        detachTool = attachTextTool(s.canvas, {
            place: (at, boxWidth) => get().addText({ at, boxWidth }),
            edit: (target, e) => {
                get().setActiveTool('select');
                if (isTable(target))
                    return get().editTableCell(target, cellAt(target, s.canvas.getScenePoint(e)));
                if ((target as { isTextShape?: boolean }).isTextShape)
                    return get().editShapeText(target);
                const text = target as fabric.IText;
                s.canvas.setActiveObject(text);
                text.enterEditing();
                text.setCursorByClick(e as fabric.TPointerEvent); // the caret goes where the click was
            },
            toSelect: () => get().setActiveTool('select'),
        });
    });

    return {
        ...actions,
        fonts: fontFamilyConfig,
        fontSize: 16,
        bgColor: '#000000',
        setBgColor: (val) => set({ bgColor: val }),
        setFontSize: (val) => set({ fontSize: val }),
        hasShadow: false,
        setHasShadow: (val) => set({ hasShadow: val }),
        shadowColor: '',
        setShadowColor: (val) => set({ shadowColor: val }),
        fontFamily: 'Arial',
        setFontFamily: (val) => set({ fontFamily: val }),
        isBold: false,
        setIsBold: (val) => set({ isBold: val }),
        isItalic: false,
        setIsItalic: (val) => set({ isItalic: val }),
        isUnderline: false,
        setIsUnderline: (val) => set({ isUnderline: val }),
        charSpacing: 0,
        setCharSpacing: (val) => set({ charSpacing: val }),
        lineHeight: 1.2,
        setLineHeight: (val) => set({ lineHeight: val }),
        strokeColor: '#000000',
        setStrokeColor: (val) => set({ strokeColor: val }),
        textAlign: '',
        setTextAlign: (val) => set({ textAlign: val }),

        // Fabric types are 'Textbox' / 'IText' / 'Text' (case differs by version)
        updateText: (rawProps, opts = {}) => {
            const canvas = get().canvas;
            if (!canvas) return;

            const props = { ...rawProps };
            // plain { color, blur, offsetX, offsetY } -> fabric.Shadow (null removes it)
            if (props.shadow && !(props.shadow instanceof fabric.Shadow)) {
                props.shadow = new fabric.Shadow(props.shadow);
            }

            // text boxes AND the text inside shapes / sticky notes (lib/textTargets)
            const found = textTargets(canvas.getActiveObjects());
            if (found.length === 0) return;
            const targets = found.map((f) => f.text as TextObject);
            const refit = () => refitHolders(found);

            targets.forEach((o) => {
                const charProps: Record<string, unknown> = {};
                const boxProps: Record<string, unknown> = {};
                for (const [k, v] of Object.entries(props)) {
                    (CHAR_PROPS.has(k) ? charProps : boxProps)[k] = v;
                }

                const start = o.selectionStart ?? 0;
                const end = o.selectionEnd ?? 0;
                const hasRange = !!o.isEditing && end > start;

                if (hasRange && Object.keys(charProps).length) {
                    // style only the highlighted characters
                    o.setSelectionStyles(charProps, start, end);
                    o.set(boxProps);
                } else {
                    // whole box: drop per-character overrides of the same props so the change shows
                    // keys come from CHAR_PROPS, i.e. character style properties
                    const restyle = () => {
                        Object.keys(charProps).forEach((k) =>
                            o.removeStyle(k as Parameters<typeof o.removeStyle>[0]),
                        );
                        o.set(props);
                    };
                    if ('fontSize' in props) keepScripts(o, restyle);
                    else restyle();
                }
                o.initDimensions();
                o.setCoords();
            });

            refit();
            if (typeof props.fontFamily === 'string') {
                remeasureWhenLoaded(targets, props.fontFamily, canvas, refit);
            }

            canvas.requestRenderAll();
            if (opts.history !== false) get().saveState?.();
        },

        setTextCase: (mode) => {
            const canvas = get().canvas;
            if (!canvas) return;
            const found = textTargets(canvas.getActiveObjects());
            if (found.length === 0) return;
            const targets = found.map((f) => f.text as TextObject);

            targets.forEach((o) => {
                // upper / lower / title keep the length for almost all text, so per-character styles stay aligned
                o.set({ text: toCase(String(o.text ?? ''), mode) });
                o.initDimensions();
                o.setCoords();
            });
            refitHolders(found);
            canvas.requestRenderAll();
            get().saveState?.();
        },

        addText: (textObj: TextInput = {}) => {
            const canvas = get().canvas;
            if (!canvas) return;

            // `fontSize` and `width` are base sizes: sized for the page / zoom (lib/canvas/creationScale)
            const k = creationScaleOf(get());
            const { at, boxWidth } = textObj;
            const {
                text = at ? '' : 'Enter text', // placeholder text
                fontSize: baseFontSize = 36,
                bold = false,
                italic = false,
                underline = false,
                fontFamily = 'Arial',
                width: baseWidth = 200,
                textColor = '#000000',
                placeholderColor = '#9ca3af',
            } = textObj;

            const fontSize = baseFontSize * k;
            const width = boxWidth ?? baseWidth * k;
            const origin = at ? ({ originX: 'left', originY: 'top' } as const) : CENTERED; // typing grows it down
            const pos = at ?? canvas.getVpCenter();
            // adding a text ends the Text tool: the next click selects, or finishes the typing
            if (get().activeTool === 'text') get().setActiveTool('select');

            const fabricText = new fabric.Textbox(text, {
                left: pos.x,
                top: pos.y,
                ...origin,
                fontSize,
                fontWeight: bold ? 'bold' : 'normal',
                fontStyle: italic ? 'italic' : 'normal',
                underline,
                fill: at ? textColor : placeholderColor, // starts as placeholder
                fontFamily,
                width,
                editable: true,
                objectCaching: false,
                padding: 4,
                // wrap at word boundaries (true broke words mid-word)
                splitByGrapheme: false,
            });

            if (at) {
                // a click: its first line sits on the pointer
                if (boxWidth === undefined) fabricText.set({ top: at.y - fabricText.height / 2 });
                get().saveState?.(true); // pending changes are their own step
                get().pauseHistory?.();
                endDraft = () => {
                    endDraft = null;
                    get().resumeHistory?.();
                };
                fabricText.on('editing:exited', () => {
                    if (!fabricText.text.trim()) canvas.remove(fabricText);
                    endDraft?.(); // after the removal: an empty text leaves no undo step
                });
            } else {
                // Placeholder handling that no longer overwrites a color the user picked
                wirePlaceholderBehavior(fabricText, canvas, { text, textColor, placeholderColor });
            }

            canvas.add(fabricText);
            canvas.setActiveObject(fabricText);

            // Enter editing immediately
            fabricText.enterEditing();
            setTimeout(() => {
                fabricText.hiddenTextarea?.focus();
                fabricText.selectAll();
            }, 0);

            set({ showTextToolbar: true, selectedObject: fabricText }, false, 'text/add');
            get().saveState?.();
            canvas.requestRenderAll();
        },
    };
};
