import * as fabricNS from 'fabric';
import type { SliceCreator } from '../types';

export type BackgroundStyle = 'none' | 'grid' | 'ruled' | 'dots' | 'isometric';

type PatternFactoryCtx = {
    get: Parameters<SliceCreator<object>>[1];
};

type PatternFactory = (ctx: PatternFactoryCtx) => fabricNS.Pattern | null;

// Fabric 7 is an ES module namespace (no `fabric` default export, BUG-143)
const getFabric = () => fabricNS;

const gridPattern: PatternFactory = ({ get }) => {
    const fabric = getFabric();

    const size = Math.max(2, get().patternSize);
    const majorEvery = Math.max(1, get().gridMajorEvery);
    const tileSize = size * majorEvery;

    const tile = document.createElement('canvas');
    tile.width = tile.height = tileSize;

    const ctx = tile.getContext('2d');
    if (!ctx) return null;

    const drawLine = (x1, y1, x2, y2, w, color) => {
        ctx.beginPath();
        ctx.moveTo(x1 + 0.5, y1 + 0.5);
        ctx.lineTo(x2 + 0.5, y2 + 0.5);
        ctx.lineWidth = w;
        ctx.strokeStyle = color;
        ctx.stroke();
    };

    for (let i = 1; i < majorEvery; i++) {
        const p = i * size;
        drawLine(p, 0, p, tileSize, get().gridLineWidth, get().gridColor);
        drawLine(0, p, tileSize, p, get().gridLineWidth, get().gridColor);
    }

    drawLine(
        tileSize - 1,
        0,
        tileSize - 1,
        tileSize,
        get().gridMajorLineWidth,
        get().gridMajorColor,
    );
    drawLine(
        0,
        tileSize - 1,
        tileSize,
        tileSize - 1,
        get().gridMajorLineWidth,
        get().gridMajorColor,
    );

    return new fabric.Pattern({ source: tile, repeat: 'repeat' });
};

const ruledPattern: PatternFactory = ({ get }) => {
    const fabric = getFabric();

    const h = Math.max(2, get().ruledLineHeight);
    const tile = document.createElement('canvas');
    tile.width = 2;
    tile.height = h;

    const ctx = tile.getContext('2d');
    if (!ctx) return null;

    ctx.beginPath();
    ctx.moveTo(0, h - 1 + 0.5);
    ctx.lineTo(tile.width, h - 1 + 0.5);
    ctx.lineWidth = get().ruledLineWidth;
    ctx.strokeStyle = get().ruledColor;
    ctx.stroke();

    return new fabric.Pattern({ source: tile, repeat: 'repeat' });
};

const dotsPattern: PatternFactory = ({ get }) => {
    const fabric = getFabric();

    const gap = Math.max(6, get().patternSize);
    const tile = document.createElement('canvas');
    tile.width = tile.height = gap;

    const ctx = tile.getContext('2d');
    if (!ctx) return null;

    ctx.beginPath();
    ctx.arc(1, 1, 1, 0, Math.PI * 2);
    ctx.fillStyle = get().gridColor;
    ctx.fill();

    return new fabric.Pattern({ source: tile, repeat: 'repeat' });
};

const isometricPattern: PatternFactory = ({ get }) => {
    const fabric = getFabric();

    const size = Math.max(16, get().patternSize * 2);
    const tile = document.createElement('canvas');
    tile.width = tile.height = size;

    const ctx = tile.getContext('2d');
    if (!ctx) return null;

    ctx.strokeStyle = get().gridColor;
    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.lineTo(size / 2, 0);
    ctx.lineTo(size, size);
    ctx.stroke();

    return new fabric.Pattern({ source: tile, repeat: 'repeat' });
};

const BACKGROUND_PATTERNS: Record<BackgroundStyle, PatternFactory | null> = {
    none: null,
    grid: gridPattern,
    ruled: ruledPattern,
    dots: dotsPattern,
    isometric: isometricPattern,
};

export const createBackgroundSlice = (set, get, _store) => ({
    backgroundStyle: 'none' as BackgroundStyle,

    /** Background pattern cell size (BUG-002: was `gridSize`, which the notebook grid owns). */
    patternSize: 20,
    gridColor: '#e0e0e0',
    gridMajorEvery: 5,
    gridMajorColor: '#bdbdbd',
    gridLineWidth: 1,
    gridMajorLineWidth: 1,

    ruledLineHeight: 24,
    ruledColor: '#c0d6ff',
    ruledLineWidth: 1,

    setGridOptions: (opts) => {
        set(opts);
        get().drawBackground();
    },

    setRuledOptions: (opts) => {
        set(opts);
        get().drawBackground();
    },

    drawBackground: () => {
        const canvas = get().canvas;
        if (!canvas) return;

        const style: BackgroundStyle = get().backgroundStyle;
        const factory = BACKGROUND_PATTERNS[style];

        if (!factory) {
            // no pattern: the page keeps its own colour (BUG-022: this used to null it on every
            // fit / page-size reset, so the background vanished)
            const pageBackground = get().pageBackground;
            if (typeof pageBackground === 'string' && pageBackground) {
                canvas.backgroundColor = pageBackground;
            }
            canvas.requestRenderAll();
            return;
        }

        const pattern = factory({ get });
        canvas.backgroundColor = pattern || null;
        canvas.requestRenderAll();
    },
});
