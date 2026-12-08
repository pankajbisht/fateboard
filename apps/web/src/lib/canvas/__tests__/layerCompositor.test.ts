/**
 * Layer compositor on a real Fabric canvas. jsdom has no 2D pixels here, so the contexts are recording fakes:
 * the tests check what draws where (straight onto the canvas or into a layer buffer), the composite calls
 * (opacity, blend, clipping), the stack order, hit testing, the drag cache and SVG export. Real pixels are
 * checked in the browser (e2e/doc-layers.spec.ts).
 */
import * as fabric from 'fabric';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { celFilter } from '../cels';
import { makeLayer, type DocLayer } from '../docLayers';
import { installLayerCompositor, type LayerCompositorHost } from '../layerCompositor';

const L = (id: string, patch: Partial<DocLayer> = {}) => makeLayer({ name: id, ...patch }, id);

type Fake = CanvasRenderingContext2D & { log: string[]; label: string };
let made = 0;
/** A recording 2D context on a fake canvas element. */
function fakeCtx(
    label: string,
    el: { width: number; height: number } = { width: 100, height: 100 },
) {
    const log: string[] = [];
    const ctx = {
        label,
        log,
        canvas: el,
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        imageSmoothingEnabled: true,
        save() {},
        restore() {},
        setTransform() {},
        clearRect() {},
        getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
        drawImage(src: { label?: string }) {
            log.push(
                `${src.label ?? 'canvas'} a=${this.globalAlpha} ${this.globalCompositeOperation}`,
            );
        },
    };
    Object.assign(el, { getContext: () => ctx });
    return ctx as unknown as Fake;
}
const buffers: Fake[] = [];
const createBuffer = () => {
    const el = { width: 0, height: 0, label: `buf${++made}` };
    buffers.push(fakeCtx(el.label, el));
    return el as unknown as HTMLCanvasElement;
};

let canvas: fabric.Canvas;
let layers: DocLayer[];
let uninstall: () => void;
let drawn: string[];

function setup(list: DocLayer[], extra: Partial<LayerCompositorHost> = {}) {
    canvas = new fabric.Canvas(document.createElement('canvas'), {
        width: 100,
        height: 100,
        renderOnAddRemove: false,
        preserveObjectStacking: true,
    });
    layers = list;
    drawn = [];
    uninstall = installLayerCompositor(canvas, { getLayers: () => layers, createBuffer, ...extra });
}

/** A rect that logs "<name>@<context label>" when it is drawn. */
function obj(name: string, layerId: string, left = 0, top = 0, size = 50) {
    const r = new fabric.Rect({
        left,
        top,
        width: size,
        height: size,
        originX: 'left',
        originY: 'top',
    });
    Object.assign(r, { layerId, name });
    vi.spyOn(r, 'render').mockImplementation((ctx) => {
        drawn.push(`${name}@${(ctx as Fake).label}`);
    });
    return r;
}

const renderTo = (ctx: Fake) =>
    (canvas as unknown as { _renderObjects: (c: unknown, o: unknown) => void })._renderObjects(
        ctx,
        canvas.getObjects(),
    );

afterEach(() => {
    uninstall?.();
    canvas?.dispose();
});

describe('layer compositor', () => {
    it('one plain layer (every old document) uses plain Fabric rendering', () => {
        setup([L('a')]);
        canvas.add(obj('x', 'a'), obj('y', 'a'));
        renderTo(fakeCtx('main'));
        expect(drawn).toEqual(['x@main', 'y@main']);
    });

    it('draws by layer whatever the add order, and re-sorts the stack (hit testing walks it)', () => {
        setup([L('bottom'), L('top')]);
        const red = obj('red', 'top');
        const blue = obj('blue', 'bottom');
        canvas.add(red, blue);
        renderTo(fakeCtx('main'));
        expect(drawn).toEqual(['blue@main', 'red@main']);
        expect(canvas.getObjects()).toEqual([blue, red]);
    });

    it('hidden layers and hidden folders draw nothing; objects with no layer go to the bottom one', () => {
        setup([
            L('a'),
            L('h', { visible: false }),
            L('f', { kind: 'folder', visible: false }),
            L('b', { parentId: 'f' }),
        ]);
        canvas.add(obj('x', 'h'), obj('y', 'b'), obj('z', 'nope'));
        renderTo(fakeCtx('main'));
        expect(drawn).toEqual(['z@main']);
    });

    it('layer opacity / blend: the layer draws into one buffer, composited once', () => {
        setup([L('a', { opacity: 0.5, blend: 'multiply' })]);
        canvas.add(obj('x', 'a'), obj('y', 'a', 30, 30));
        const main = fakeCtx('main');
        renderTo(main);
        expect(drawn.every((d) => d.startsWith('x@buf') || d.startsWith('y@buf'))).toBe(true);
        expect(main.log).toEqual([expect.stringMatching(/^buf\d+ a=0.5 multiply$/)]);
    });

    it('clipping: the clipped layer is masked by the base, then the base composites once', () => {
        setup([L('base'), L('ink', { clip: true, blend: 'screen' })]);
        canvas.add(obj('b', 'base'), obj('i', 'ink'));
        const main = fakeCtx('main');
        renderTo(main);
        expect(drawn.find((d) => d.startsWith('b@'))).toMatch(/^b@buf/);
        expect(drawn.find((d) => d.startsWith('i@'))).toMatch(/^i@buf/);
        const blits = buffers.flatMap((b) => b.log);
        expect(blits.some((l) => l.endsWith('destination-in'))).toBe(true); // ink masked by the base
        expect(blits.some((l) => l.endsWith('screen'))).toBe(true); // then blended onto it
        expect(main.log).toEqual([expect.stringMatching(/^buf\d+ a=1 source-over$/)]);
    });

    it('objects on hidden or locked layers cannot be clicked or kept selected', () => {
        setup([L('a', { locked: true }), L('b')]);
        const locked = obj('locked', 'a', 0, 0, 100);
        const free = obj('free', 'b', 0, 0, 20);
        canvas.add(locked, free);
        locked.setCoords();
        free.setCoords();
        const check = (o: fabric.FabricObject) =>
            (
                canvas as unknown as { _checkTarget: (o: unknown, p: fabric.Point) => boolean }
            )._checkTarget(o, new fabric.Point(10, 10));
        expect(check(locked)).toBe(false);
        expect(check(free)).toBe(true);
        canvas.setActiveObject(new fabric.ActiveSelection([locked, free], { canvas }));
        canvas.fire('selection:created', { selected: [locked, free] } as never);
        expect(canvas.getActiveObject()).toBe(free);
    });

    it('while one layer is dragged, the layers below come from a cache', () => {
        setup([L('back'), L('front')]);
        const many = Array.from({ length: 25 }, (_, i) => obj(`b${i}`, 'back'));
        const moving = obj('moving', 'front');
        canvas.add(...many, moving);
        const main = fakeCtx('main', canvas.getElement());
        (canvas as unknown as { _currentTransform: unknown })._currentTransform = {
            target: moving,
        };
        renderTo(main); // first frame: draws everything, keeps the back layer as a picture
        expect(drawn.filter((d) => d.startsWith('b')).length).toBe(25);
        drawn = [];
        main.log.length = 0;
        renderTo(main);
        expect(drawn).toEqual(['moving@main']); // the back layer was not redrawn
        expect(main.log).toEqual([expect.stringMatching(/^buf\d+ a=1 copy$/)]);
        (canvas as unknown as { _currentTransform: unknown })._currentTransform = null;
        drawn = [];
        renderTo(main);
        expect(drawn.length).toBe(26); // drag over: full redraw
    });

    it('a layer with rig bones that follow the dragged object is not cached (BUG-232)', () => {
        setup([L('back'), L('arm'), L('body')]);
        const many = Array.from({ length: 25 }, (_, i) => obj(`b${i}`, 'back'));
        const hand = obj('hand', 'arm');
        Object.assign(hand, { rig: { parent: 'torso' } });
        const torso = obj('torso', 'body');
        canvas.add(...many, hand, torso);
        const main = fakeCtx('main', canvas.getElement());
        (canvas as unknown as { _currentTransform: unknown })._currentTransform = { target: torso };
        renderTo(main);
        drawn = [];
        renderTo(main);
        expect(drawn).toEqual(['hand@main', 'torso@main']);
        (canvas as unknown as { _currentTransform: unknown })._currentTransform = null;
    });

    it('SVG export leaves out hidden layers and wraps layer opacity / blend', () => {
        setup([L('a', { visible: false }), L('b', { opacity: 0.5, blend: 'multiply' })]);
        const hidden = new fabric.Rect({ width: 10, height: 10, fill: '#ff0000' });
        const shown = new fabric.Rect({ width: 10, height: 10, fill: '#00ff00' });
        Object.assign(hidden, { layerId: 'a' });
        Object.assign(shown, { layerId: 'b' });
        canvas.add(hidden, shown);
        const svg = canvas.toSVG();
        expect(svg).not.toContain('rgb(255,0,0)');
        expect(svg).toContain('rgb(0,255,0)');
        expect(svg).toContain('<g opacity="0.5" style="mix-blend-mode: multiply">');
    });

    it('master page underlay: drawn under every layer, plain or layered, and first in SVG', () => {
        const master = obj('master', 'none');
        const shown = new fabric.Rect({ width: 5, height: 5, fill: '#0000ff' });
        for (const list of [[L('a')], [L('a', { opacity: 0.5 })]]) {
            setup(list, { underlay: () => [master] });
            canvas.add(obj('x', 'a'));
            renderTo(fakeCtx('main'));
            expect(drawn[0]).toBe('master@main');
            uninstall();
            canvas.dispose();
        }
        setup([L('a')], { underlay: () => [shown] });
        const svg = canvas.toSVG();
        expect(svg).toContain('rgb(0,0,255)');
    });

    it('SVG export clips a clipped layer to the layer below (BUG-231)', () => {
        setup([L('base'), L('paint', { clip: true, blend: 'multiply' })]);
        const base = new fabric.Rect({ width: 10, height: 10, fill: '#ff0000' });
        const paint = new fabric.Rect({ width: 40, height: 40, fill: '#00ff00' });
        Object.assign(base, { layerId: 'base' });
        Object.assign(paint, { layerId: 'paint' });
        canvas.add(base, paint);
        const doc = new DOMParser().parseFromString(canvas.toSVG(), 'image/svg+xml');
        const mask = doc.querySelector('mask')!;
        const used = mask.querySelector('use')!.getAttribute('xlink:href')!.slice(1);
        expect(doc.getElementById(used)!.innerHTML).toContain('rgb(255,0,0)');
        const clipped = doc.querySelector(`g[mask="url(#${mask.id})"]`)!;
        expect(clipped.innerHTML).toContain('rgb(0,255,0)');
        expect(clipped.getAttribute('style')).toBe('mix-blend-mode: multiply');
    });

    it('master page underlay keeps its layer opacity and clipping (BUG-235)', () => {
        const [low, high] = [obj('low', 'm1'), obj('high', 'm2')];
        const underlay = Object.assign([low, high], {
            layers: [L('m1', { opacity: 0.5 }), L('m2')],
        });
        setup([L('a')], { underlay: () => underlay });
        renderTo(fakeCtx('main'));
        expect(drawn).toEqual([expect.stringMatching(/^low@buf/), 'high@main']);

        const blue = new fabric.Rect({ width: 5, height: 5, fill: '#0000ff' });
        Object.assign(blue, { layerId: 'm1' });
        uninstall();
        canvas.dispose();
        setup([L('a')], {
            underlay: () => Object.assign([blue], { layers: [L('m1', { opacity: 0.5 })] }),
        });
        expect(canvas.toSVG()).toContain('<g opacity="0.5">');
    });

    it('page guides overlay: on the board only, never in exports', () => {
        const paint = vi.fn();
        setup([L('a')], { paintOverlay: paint });
        renderTo(fakeCtx('export'));
        expect(paint).not.toHaveBeenCalled();
        renderTo(fakeCtx('main', canvas.getElement()));
        expect(paint).toHaveBeenCalledTimes(1);
    });

    it('uninstall puts plain Fabric back', () => {
        setup([L('a', { visible: false })]);
        canvas.add(obj('x', 'a'));
        uninstall();
        renderTo(fakeCtx('main'));
        expect(drawn).toEqual(['x@main']);
        expect(Object.prototype.hasOwnProperty.call(canvas, '_renderObjects')).toBe(false);
    });
});

describe('frame-by-frame layers and the light table', () => {
    const CELS = [
        { id: 'c1', time: 0 },
        { id: 'c2', time: 100 },
    ];
    let time = 0;
    const celled = (name: string, celId?: string, fill = '#000000') => {
        const r = obj(name, 'ink', 0, 0, 100);
        Object.assign(r, { celId, fill });
        r.setCoords();
        return r;
    };

    it('only the exposed drawing draws, can be clicked and is exported; the objects stay as they are', () => {
        setup([L('ink', { cels: CELS })], { celFilter: () => celFilter(layers, time) });
        const one = celled('one', 'c1', '#ff0000');
        const two = celled('two', 'c2', '#00ff00');
        const free = celled('free');
        canvas.add(one, two, free);
        time = 0;
        renderTo(fakeCtx('main'));
        expect(drawn).toEqual(['one@main', 'free@main']);
        drawn.length = 0;
        time = 150;
        renderTo(fakeCtx('main'));
        expect(drawn).toEqual(['two@main', 'free@main']);
        const check = (o: fabric.FabricObject) =>
            (
                canvas as unknown as { _checkTarget: (o: unknown, p: fabric.Point) => boolean }
            )._checkTarget(o, new fabric.Point(10, 10));
        expect(check(one)).toBe(false);
        expect(check(two)).toBe(true);
        (one.render as unknown as { mockRestore: () => void }).mockRestore();
        (two.render as unknown as { mockRestore: () => void }).mockRestore();
        const svg = canvas.toSVG();
        expect(svg).toContain('rgb(0,255,0)');
        expect(svg).not.toContain('rgb(255,0,0)');
        expect(one.visible).toBe(true);
        expect(canvas.getObjects()).toHaveLength(3);
    });

    it('the light table fades the other layers on the board only', () => {
        setup([L('a'), L('b')], { layerFade: (id) => (id === 'a' ? 0.3 : 1) });
        const alphas: string[] = [];
        for (const [name, id] of [
            ['x', 'a'],
            ['y', 'b'],
        ]) {
            const r = obj(name, id);
            vi.spyOn(r, 'render').mockImplementation(
                (ctx) => void alphas.push(`${name}=${(ctx as Fake).globalAlpha}`),
            );
            canvas.add(r);
        }
        const withStack = (ctx: Fake) => {
            const stack: number[] = [];
            ctx.save = () => void stack.push(ctx.globalAlpha);
            ctx.restore = () => void (ctx.globalAlpha = stack.pop() ?? 1);
            return ctx;
        };
        renderTo(withStack(fakeCtx('main', canvas.getElement())));
        expect(alphas).toEqual(['x=0.3', 'y=1']);
        alphas.length = 0;
        renderTo(withStack(fakeCtx('export')));
        expect(alphas).toEqual(['x=1', 'y=1']);
    });
});
