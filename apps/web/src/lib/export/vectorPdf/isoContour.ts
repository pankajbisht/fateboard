/**
 * Outlines of an alpha picture at half coverage, to a fraction of a pixel (marching squares; pure). Letters of a vector
 * PDF are traced with it: the smooth edge of a letter says where its outline runs between two pixels, so a 512 px letter
 * gives an outline that stays clean at poster size. Loops are closed; filled with the even-odd rule holes stay holes.
 */
export type XY = [number, number];

/** `alpha` is w × h values 0 … 255; what lies outside counts as empty. */
export function isoContour(alpha: ArrayLike<number>, w: number, h: number, level = 127.5): XY[][] {
    const at = (x: number, y: number) =>
        x < 0 || y < 0 || x >= w || y >= h ? 0 : alpha[y * w + x]!;
    const W = w + 2;
    /** Where the outline crosses the edge between two pixel centers; `down` edges get their own ids. */
    const points = new Map<number, XY>();
    const cross = (x: number, y: number, down: boolean) => {
        const id = ((y + 1) * W + x + 1) * 2 + (down ? 1 : 0);
        if (!points.has(id)) {
            const a = at(x, y);
            const b = down ? at(x, y + 1) : at(x + 1, y);
            const t = (level - a) / (b - a);
            points.set(id, down ? [x + 0.5, y + t + 0.5] : [x + t + 0.5, y + 0.5]);
        }
        return id;
    };
    /** Every crossing joins two pieces. */
    const links = new Map<number, number[]>();
    const join = (a: number, b: number) => {
        for (const [p, q] of [
            [a, b],
            [b, a],
        ] as const) {
            const list = links.get(p);
            if (list) list.push(q);
            else links.set(p, [q]);
        }
    };
    for (let y = -1; y < h; y++)
        for (let x = -1; x < w; x++) {
            const [tl, tr] = [at(x, y) > level, at(x + 1, y) > level];
            const [bl, br] = [at(x, y + 1) > level, at(x + 1, y + 1) > level];
            if (tl === tr && tr === bl && bl === br) continue;
            const top = tl !== tr ? cross(x, y, false) : -1;
            const bottom = bl !== br ? cross(x, y + 1, false) : -1;
            const left = tl !== bl ? cross(x, y, true) : -1;
            const right = tr !== br ? cross(x + 1, y, true) : -1;
            const ends = [top, right, bottom, left].filter((e) => e >= 0);
            if (ends.length === 2) join(ends[0]!, ends[1]!);
            else if (tl) {
                join(top, left); // two corners touch: kept apart
                join(bottom, right);
            } else {
                join(top, right);
                join(bottom, left);
            }
        }
    const loops: XY[][] = [];
    const seen = new Set<number>();
    for (const start of links.keys()) {
        if (seen.has(start)) continue;
        const loop: XY[] = [];
        for (let id: number | undefined = start; id !== undefined;) {
            seen.add(id);
            loop.push(points.get(id)!);
            id = links.get(id)!.find((n) => !seen.has(n));
        }
        if (loop.length > 2) loops.push(loop);
    }
    return loops;
}
