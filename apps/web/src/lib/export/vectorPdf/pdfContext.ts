/**
 * The part of CanvasRenderingContext2D that Fabric's shapes and texts draw with, writing PDF operators: an object's own
 * `render` runs against it. Points are kept in page points as they are added (like a canvas does), so a change of the
 * matrix between path and paint (Fabric's gradients, uniform strokes) means the same as on the screen.
 */
import type { Glyphs } from './glyphs';
import { apply, IDENTITY, invert, times, type M } from './matrix';
import { num, type Box4, type Picture, type Res, type ResourceItem } from './pdfDoc';
import { parseRgba, PdfGradient, rgbOps } from './pdfPaint';
import { sheet, toPicture, type PictureQuality } from './pictures';

type Paint = string | PdfGradient;
/** What `save` keeps. */
const STATE = [
    ...['m', 'fillStyle', 'strokeStyle', 'globalAlpha', 'lineWidth', 'lineCap', 'lineJoin'],
    ...['miterLimit', 'lineDashOffset', 'dash', 'font', 'clips'],
] as const;
type Saved = Record<string, unknown> & { clips: number };

const CAP = { butt: 0, round: 1, square: 2 };
const JOIN = { miter: 0, round: 1, bevel: 2 };

export class PdfContext {
    /** Fabric asks for the text direction here. */
    readonly canvas = document.createElement('canvas');
    private saved: Saved[] = [];
    private path: { op: 'm' | 'l' | 'c' | 'h'; p: number[] }[] = [];
    private at: [number, number] = [0, 0];
    private out: string[] = [];
    private names = new Map<string, ResourceItem>();
    private byKey = new Map<string, string>();
    private ids = 0;
    private dash: number[] = [];
    private clips = 0;
    private words: {
        text: string;
        x: number;
        y: number;
        em: number;
        end: number;
        matrix: string;
        m: M;
    } | null = null;

    fillStyle: Paint = '#000000';
    strokeStyle: Paint = '#000000';
    globalAlpha = 1;
    lineWidth = 1;
    lineCap: CanvasLineCap = 'butt';
    lineJoin: CanvasLineJoin = 'miter';
    miterLimit = 10;
    lineDashOffset = 0;
    font = '10px sans-serif';
    // asked for by Fabric, without meaning here (objects with them are drawn as pictures)
    globalCompositeOperation = 'source-over';
    textBaseline = 'alphabetic';
    textAlign = 'left';
    direction = 'ltr';
    letterSpacing = '0px';
    imageSmoothingEnabled = true;
    shadowColor = '';
    shadowBlur = 0;
    shadowOffsetX = 0;
    shadowOffsetY = 0;

    /** Object px → page points (y up). */
    private m: M;
    private readonly glyphs: Glyphs;
    private readonly pixels: { dpi: number; quality: PictureQuality };

    constructor(m: M, glyphs: Glyphs, pixels: { dpi: number; quality: PictureQuality }) {
        this.m = m;
        this.glyphs = glyphs;
        this.pixels = pixels;
    }

    /* ---------------------------------- state --------------------------------- */

    private snapshot(): Saved {
        const all = this as unknown as Record<string, unknown>;
        return Object.fromEntries(STATE.map((k) => [k, all[k]])) as Saved;
    }
    save() {
        this.saved.push(this.snapshot());
    }
    restore() {
        const before = this.saved.pop();
        if (!before) return;
        for (let n = this.clips; n > before.clips; n--) this.out.push('Q\n');
        Object.assign(this, before);
    }
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
        this.m = times(this.m, [a, b, c, d, e, f]);
    }
    /** The matrix as it is, not on top of the current one. */
    setMatrix(m: M) {
        this.m = m;
    }
    translate(x: number, y: number) {
        this.transform(1, 0, 0, 1, x, y);
    }
    scale(x: number, y: number) {
        this.transform(x, 0, 0, y, 0, 0);
    }
    rotate(r: number) {
        this.transform(Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0);
    }
    getTransform() {
        const [a, b, c, d, e, f] = this.m;
        return { a, b, c, d, e, f };
    }
    setLineDash(d: number[]) {
        this.dash = d.length % 2 ? [...d, ...d] : [...d];
    }
    getLineDash() {
        return this.dash;
    }

    /* ---------------------------------- paths --------------------------------- */

    private add(op: 'm' | 'l' | 'c', ...xy: number[]) {
        const p: number[] = [];
        for (let i = 0; i < xy.length; i += 2) p.push(...apply(this.m, xy[i]!, xy[i + 1]!));
        this.path.push({ op, p });
        this.at = [xy[xy.length - 2]!, xy[xy.length - 1]!];
    }
    beginPath() {
        this.path = [];
    }
    moveTo(x: number, y: number) {
        this.add('m', x, y);
    }
    lineTo(x: number, y: number) {
        this.add(this.path.length ? 'l' : 'm', x, y);
    }
    bezierCurveTo(...p: [number, number, number, number, number, number]) {
        this.add('c', ...p);
    }
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
        const [x0, y0] = this.at;
        const third = (a: number, b: number) => a + ((b - a) * 2) / 3;
        this.add('c', third(x0, cx), third(y0, cy), third(x, cx), third(y, cy), x, y);
    }
    closePath() {
        if (this.path.length) this.path.push({ op: 'h', p: [] });
    }
    rect(x: number, y: number, w: number, h: number) {
        this.moveTo(x, y);
        this.lineTo(x + w, y);
        this.lineTo(x + w, y + h);
        this.lineTo(x, y + h);
        this.closePath();
    }
    arc(x: number, y: number, r: number, from: number, to: number, back = false) {
        this.ellipse(x, y, r, r, 0, from, to, back);
    }
    ellipse(
        x: number,
        y: number,
        rx: number,
        ry: number,
        turn: number,
        from: number,
        to: number,
        back = false,
    ) {
        const full = 2 * Math.PI;
        let sweep = to - from;
        if (back)
            sweep =
                sweep <= -full ? -full : -(((-sweep % full) + full) % full || (sweep ? full : 0));
        else sweep = sweep >= full ? full : ((sweep % full) + full) % full;
        const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
        const step = sweep / n;
        const k = (4 / 3) * Math.tan(step / 4);
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
        const on = (u: number, v: number): [number, number] => [
            x + u * rx * cos - v * ry * sin,
            y + u * rx * sin + v * ry * cos,
        ];
        this.lineTo(...on(Math.cos(from), Math.sin(from)));
        for (let i = 0; i < n; i++) {
            const [a, b] = [from + i * step, from + (i + 1) * step];
            const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
            this.add(
                'c',
                ...on(ca - k * sa, sa + k * ca),
                ...on(cb + k * sb, sb - k * cb),
                ...on(cb, sb),
            );
        }
    }

    private pathOps(m: M = IDENTITY) {
        return this.path
            .map(({ op, p }) => {
                const xy: string[] = [];
                for (let i = 0; i < p.length; i += 2)
                    xy.push(...apply(m, p[i]!, p[i + 1]!).map(num));
                return [...xy, op].join(' ');
            })
            .join('\n');
    }

    /* ---------------------------------- paint --------------------------------- */

    private use(prefix: string, item: ResourceItem, key?: string) {
        const known = key && this.byKey.get(key);
        if (known) return known;
        const name = `${prefix}${++this.ids}`;
        this.names.set(name, item);
        if (key) this.byKey.set(key, name);
        return name;
    }
    private opacity(alpha: number) {
        if (alpha >= 1) return '';
        const a = num(Math.max(0, alpha));
        const dict = `<< /Type /ExtGState /ca ${a} /CA ${a} >>`;
        return `/${this.use('G', { kind: 'ExtGState', dict }, dict)} gs\n`;
    }
    private paintOps(paint: Paint, stroke: boolean) {
        if (paint instanceof PdfGradient) {
            const dict = paint.dict(this.m);
            const name = this.use('P', { kind: 'Pattern', dict }, dict);
            const [cs, scn] = stroke ? ['CS', 'SCN'] : ['cs', 'scn'];
            return `${this.opacity(this.globalAlpha)}/Pattern ${cs} /${name} ${scn}\n`;
        }
        const color = parseRgba(String(paint));
        return this.opacity(color.alpha * this.globalAlpha) + rgbOps(color, stroke ? 'RG' : 'rg');
    }

    fill(rule?: string) {
        if (!this.path.length) return;
        this.out.push(
            `q\n${this.paintOps(this.fillStyle, false)}${this.pathOps()}\n${rule === 'evenodd' ? 'f*' : 'f'}\nQ\n`,
        );
    }
    stroke() {
        const back = invert(this.m);
        if (!this.path.length || !back || !(this.lineWidth > 0)) return;
        const { m, lineWidth, lineCap, lineJoin, miterLimit, dash, lineDashOffset } = this;
        // the width belongs to the matrix in effect now: the path goes through its inverse
        this.out.push(
            `q\n${this.paintOps(this.strokeStyle, true)}${m.map((v) => v.toFixed(6)).join(' ')} cm\n` +
                `${num(lineWidth)} w ${CAP[lineCap]} J ${JOIN[lineJoin]} j ${num(Math.max(1, miterLimit))} M ` +
                `[${dash.map(num).join(' ')}] ${num(lineDashOffset)} d\n${this.pathOps(back)}\nS\nQ\n`,
        );
    }
    clip(rule?: string) {
        this.out.push(`q\n${this.pathOps()}\n${rule === 'evenodd' ? 'W*' : 'W'} n\n`);
        this.clips++;
    }
    fillRect(x: number, y: number, w: number, h: number) {
        const kept = this.path;
        this.path = [];
        this.rect(x, y, w, h);
        this.fill();
        this.path = kept;
    }
    createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
        return new PdfGradient([x0, y0, x1, y1]);
    }
    createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) {
        return new PdfGradient([x0, y0, r0, x1, y1, r1]);
    }

    /* ---------------------------------- text ---------------------------------- */

    private text(text: string, x: number, y: number, paint: () => void) {
        const run = this.glyphs(this.font, text);
        if (!run) return null;
        const kept = this.path;
        this.path = [];
        const { em, width, glyphs } = run;
        for (const g of glyphs)
            for (const loop of g.outline) {
                loop.forEach(([u, v], i) => {
                    const [px, py] = [x + (g.x + u) * em, y + v * em];
                    if (i) this.lineTo(px, py);
                    else this.moveTo(px, py);
                });
                this.closePath();
            }
        paint();
        this.path = kept;
        return { em, width };
    }
    fillText(text: string, x: number, y: number) {
        const run = this.text(text, x, y, () => this.fill('evenodd'));
        if (run) this.searchable(text, x, y, run.em, run.width * run.em);
    }
    strokeText(text: string, x: number, y: number) {
        this.text(text, x, y, () => this.stroke());
    }
    /** The same words, invisible, so the text can be searched and copied (Latin letters: no font is embedded). */
    private searchable(text: string, x: number, y: number, em: number, width: number) {
        const matrix = this.m.join();
        const w = this.words;
        const gap = w ? x - w.end : 0;
        // spaced letters come one by one: together they are a word
        if (w && w.matrix === matrix && w.y === y && w.em === em && Math.abs(gap) < em * 0.4) {
            w.text += text;
            w.end = x + width;
            return;
        }
        this.flushWords();
        this.words = { text, x, y, em, end: x + width, matrix, m: this.m };
    }
    private flushWords() {
        const w = this.words;
        this.words = null;
        if (!w?.text.trim() || !/^[\x20-\x7e\xa0-\xff]*$/.test(w.text)) return;
        const dict =
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
        const font = this.use('F', { kind: 'Font', dict }, dict);
        const hex = Array.from(w.text, (c) => c.charCodeAt(0).toString(16).padStart(2, '0'));
        // stretched to the width of the letters on the page, so a selection covers them
        const measure = this.canvas.getContext('2d');
        if (measure) measure.font = `${w.em}px Helvetica, Arial, sans-serif`;
        const own = measure?.measureText(w.text).width || w.text.length * w.em * 0.5;
        const stretch = Math.min(400, Math.max(20, ((w.end - w.x) / own) * 100));
        const m = times(w.m, [1, 0, 0, -1, w.x, w.y]);
        this.out.push(
            `BT /${font} ${num(w.em)} Tf 3 Tr ${num(stretch)} Tz ${m.map(num).join(' ')} Tm <${hex.join('')}> Tj ET\n`,
        );
    }

    /* ---------------------------- pictures and groups ------------------------- */

    drawImage(image: CanvasImageSource & { width?: unknown; height?: unknown }, ...p: number[]) {
        const [sx, sy, sw, sh] =
            p.length === 8 ? p : [0, 0, Number(image.width), Number(image.height)];
        const [x, y, w, h] = p.length === 8 ? p.slice(4) : [p[0], p[1], p[2] ?? sw, p[3] ?? sh];
        if (!(sw! > 0 && sh! > 0 && w! > 0 && h! > 0)) return;
        // no more pixels than the file is meant for
        const [a, b, c, d] = this.m;
        const perPoint = this.pixels.dpi / 72;
        const px = sheet(
            Math.min(sw!, Math.hypot(a, b) * w! * perPoint),
            Math.min(sh!, Math.hypot(c, d) * h! * perPoint),
        );
        px.imageSmoothingQuality = 'high';
        px.drawImage(image, sx!, sy!, sw!, sh!, 0, 0, px.canvas.width, px.canvas.height);
        const picture = toPicture(px, this.pixels.quality);
        if (picture) this.picture(picture, x!, y!, w!, h!);
    }

    /** A picture over the box (x, y, w, h). */
    picture(p: Picture, x: number, y: number, w: number, h: number) {
        const name = this.use('Im', { kind: 'XObject', picture: p });
        const m = times(this.m, [w, 0, 0, -h, x, y + h]);
        this.out.push(
            `q\n${this.opacity(this.globalAlpha)}${m.map((v) => v.toFixed(5)).join(' ')} cm /${name} Do\nQ\n`,
        );
    }
    /** What `draw` paints becomes one picture first, then gets the opacity (parts do not show through each other). */
    group(alpha: number, box: Box4, draw: () => void) {
        this.flushWords();
        const outer = { out: this.out, names: this.names, byKey: this.byKey, ...this.snapshot() };
        Object.assign(this, {
            ...{ out: [], names: new Map(), byKey: new Map(), globalAlpha: 1, clips: 0 },
        });
        draw();
        const group = this.result();
        Object.assign(this, outer);
        const name = this.use('X', { kind: 'XObject', group, box });
        this.out.push(`q\n${this.opacity(alpha * this.globalAlpha)}/${name} Do\nQ\n`);
    }
    result(): Res {
        this.flushWords();
        return { content: this.out.join(''), names: this.names };
    }
}
