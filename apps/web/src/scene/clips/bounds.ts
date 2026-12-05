/**
 * The box an SVG path can reach (absolute commands, as `render/pathTransform.ts` writes them): every end and
 * control point, arcs widened by their radius. Conservative, never smaller than the drawing, so a clip frame cropped
 * to it loses nothing (docs/COMBAT_PACK.md §10).
 */
export type Bounds = [number, number, number, number];

const TOKEN = /[MLHVQTCSAZmlhvqtcsaz]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

export function pathBounds(d: string, into?: Bounds): Bounds {
    const b: Bounds = into ?? [Infinity, Infinity, -Infinity, -Infinity];
    const add = (x: number, y: number, r = 0) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        b[0] = Math.min(b[0], x - r);
        b[1] = Math.min(b[1], y - r);
        b[2] = Math.max(b[2], x + r);
        b[3] = Math.max(b[3], y + r);
    };
    const t = d.match(TOKEN) ?? [];
    let cmd = '';
    let x = 0;
    let y = 0;
    for (let i = 0; i < t.length;) {
        if (/^[a-z]$/i.test(t[i])) cmd = t[i++].toUpperCase();
        if (cmd === 'Z' || !cmd) {
            i++;
            continue;
        }
        const n = (k: number) => Number(t[i + k]);
        if (cmd === 'H') {
            x = n(0);
            add(x, y);
            i += 1;
        } else if (cmd === 'V') {
            y = n(0);
            add(x, y);
            i += 1;
        } else if (cmd === 'A') {
            x = n(5);
            y = n(6);
            add(x, y, Math.max(Math.abs(n(0)), Math.abs(n(1))));
            i += 7;
        } else {
            const pairs = cmd === 'C' ? 3 : cmd === 'Q' || cmd === 'S' ? 2 : 1;
            for (let k = 0; k < pairs; k++) add(n(2 * k), n(2 * k + 1));
            x = n(2 * pairs - 2);
            y = n(2 * pairs - 1);
            i += 2 * pairs;
        }
    }
    return b;
}
