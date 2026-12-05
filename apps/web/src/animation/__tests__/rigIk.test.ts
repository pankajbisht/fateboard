// @vitest-environment node
/** Cut-out rigs (ROADMAP F4 item 9d): the IK solver and the pose library helpers. */
import { describe, expect, it } from 'vitest';
import { aimOne, solveTwoBone, turn, type Pt } from '../rig/ik';
import { mirrorTurns, normalizePoses, otherSide } from '../rig/poses';

const rot = (p: Pt, about: Pt, a: number): [number, number] => {
    const [x, y] = [p[0] - about[0], p[1] - about[1]];
    return [
        about[0] + x * Math.cos(a) - y * Math.sin(a),
        about[1] + x * Math.sin(a) + y * Math.cos(a),
    ];
};
/** The chain after the solved world turns: the root bone turns both, the lower bone then turns the rest. */
const solve = (root: Pt, mid: Pt, end: Pt, target: Pt) => {
    const s = solveTwoBone(root, mid, end, target);
    const m1 = rot(mid, root, s.root);
    const e1 = rot(end, root, s.root);
    const e2 = rot(e1, m1, s.mid - s.root);
    return { ...s, mid: m1, end: e2 };
};
const cross = (r: Pt, m: Pt, e: Pt) =>
    (m[0] - r[0]) * (e[1] - m[1]) - (m[1] - r[1]) * (e[0] - m[0]);

describe('IK', () => {
    it('turn is the short way round', () => {
        expect(turn(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2, 9);
        expect(turn(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 9);
    });

    it('one bone aims its end at the target', () => {
        expect(aimOne([0, 0], [10, 0], [0, 5])).toBeCloseTo(Math.PI / 2, 9);
        expect(aimOne([0, 0], [0, 0], [3, 3])).toBe(0);
    });

    it('two bones reach a target in range and keep the bend side', () => {
        const root: Pt = [0, 0];
        const mid: Pt = [100, 0];
        const end: Pt = [100, 80]; // bent clockwise on screen
        for (const target of [
            [120, 40],
            [-30, 90],
            [60, -100],
        ] as Pt[]) {
            const s = solve(root, mid, end, target);
            expect(s.end[0]).toBeCloseTo(target[0], 6);
            expect(s.end[1]).toBeCloseTo(target[1], 6);
            expect(Math.hypot(s.mid[0], s.mid[1])).toBeCloseTo(100, 6); // the upper bone keeps its length
            expect(Math.sign(cross(root, s.mid, s.end))).toBe(Math.sign(cross(root, mid, end)));
        }
        // bent the other way: stays that way
        const s = solve(root, mid, [100, -80], [120, 40]);
        expect(Math.sign(cross(root, s.mid, s.end))).toBe(-1);
    });

    it('out of reach: the chain stretches toward the target', () => {
        const s = solve([0, 0], [100, 0], [100, 80], [0, 500]);
        expect(Math.hypot(s.end[0], s.end[1])).toBeCloseTo(180, 3);
        expect(Math.atan2(s.end[1], s.end[0])).toBeCloseTo(Math.PI / 2, 3);
    });
});

describe('pose library', () => {
    it('otherSide swaps left / right words and .L / .R suffixes, keeping case', () => {
        expect(otherSide('Left arm')).toBe('Right arm');
        expect(otherSide('upper right leg')).toBe('upper left leg');
        expect(otherSide('LEFT HAND')).toBe('RIGHT HAND');
        expect(otherSide('arm.L')).toBe('arm.R');
        expect(otherSide('leg_R')).toBe('leg_L');
        expect(otherSide('Torso')).toBeNull();
        expect(otherSide('Leftover')).toBeNull();
    });

    it('mirrorTurns swaps the turns of paired bones and turns everything the other way', () => {
        const names: Record<string, string> = {
            a: 'Left arm',
            b: 'Right arm',
            t: 'Torso',
            s: 'Lone left',
        };
        const idOf = (n: string) => Object.keys(names).find((k) => names[k] === n);
        const out = mirrorTurns({ a: 30, b: -10, t: 5, s: 12, x: 0 }, (id) => names[id], idOf);
        expect(out).toEqual({ a: 10, b: -30, t: -5, s: -12, x: 0 });
    });

    it('normalizePoses keeps good poses only', () => {
        expect(
            normalizePoses([
                { id: 'p1', name: 'Wave', turns: { a: 10, b: 'x', c: Infinity } },
                { id: 'p1', name: 'Again' },
                { name: 'No id' },
                null,
                { id: 'p2', turns: null },
            ]),
        ).toEqual([
            { id: 'p1', name: 'Wave', turns: { a: 10 } },
            { id: 'p2', name: 'Pose', turns: {} },
        ]);
        expect(normalizePoses('nope')).toEqual([]);
    });
});
