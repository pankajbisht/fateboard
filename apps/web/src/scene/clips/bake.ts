import { actCharacter, actTiming, hashId } from '@/character/acting/act';
import { faceTracks } from '@/character/acting/face';
import { ACTING_SECONDS, LONG_SECONDS, reachesFar } from '@/character/acting/types';
import { PX_PER_CM } from '@/character/render/pageScale';
import { renderCharacter } from '@/character/render/renderCharacter';
import { characterSvg } from '@/character/render/toSvg';
import { sequenceTrack, stepsSeconds } from '@/character/acting/sequence';
import { clampSeconds, samplePoseTrack } from '@/character/rig/poseTrack';
import { project, viewMatrix } from '@/character/render/camera';
import type { Character, CharacterCamera } from '@/character/schema/types';
import { seeded } from '@fateboard/core/random';
import { buildActingClip } from '../acting/clip';
import { buildPairClip } from '../acting/pairClip';
import { soloFx } from '../acting/soloFx';
import { FRAME_W, SCENE_PX } from '../camera/projection';
import { buildFightClip, type FightClip } from '../combat/clip';
import { fxSvg } from '../fx/impact';
import { renderScene } from '../render/renderScene';
import { sceneSvg } from '../render/toSvg';
import type { SceneDrawable } from '../render/types';
import { pathBounds, type Bounds } from './bounds';
import type { CharacterClipRecipe, CharacterKeysClipRecipe, ClipRecipe } from './recipe';

/**
 * Baking a clip into drawings (docs/COMBAT_PACK.md §10): one SVG per frame, cropped to where the people are, plus
 * the place behind them and what stands in front, each drawn once. Pure and worker-safe (`clips.worker.ts` runs it
 * off the page's thread); `frameCache.ts` turns the SVGs into pixels a frame at a time. Coordinates of `box` are
 * page px of the clip object at creation scale 1 (its own size is `width` × `height`).
 */
export type Box = [number, number, number, number];

export interface ClipMeta {
    width: number;
    height: number;
    count: number;
    fps: number;
    /** impact frames (fight clips) */
    hits: number[];
    /** from this frame on, frames are drawn whole (a knockout's zoom): the place and the front layer are hidden */
    fullFrom: number;
}

export interface BakedFrame {
    svg: string;
    /** where the cropped drawing goes, camera shake included */
    box: Box;
}

export interface BakedClip {
    meta: ClipMeta;
    /** the place behind the people and what stands in front of them (null: none, a lone character) */
    base: string | null;
    over: string | null;
    frame(i: number): BakedFrame;
}

/** Screentone cell on the page, px (the Comic tone the vector drawings get, `character/board.ts`). */
const TONE_PX = 6;
/** The frame height the effect shapes are sized for (their line widths are in its pixels). */
const FX_HEIGHT = 720;

/** The clip a scene recipe bakes (null when it no longer fits its scene). */
export function bakeSceneRecipe(r: ClipRecipe): FightClip | null {
    if (r.kind === 'character' || r.kind === 'keys') return null;
    if (r.kind === 'pair')
        return buildPairClip(r.scene, r.a, r.b, r.action, r.seconds, { camera: r.camera });
    return r.kind === 'acting'
        ? buildActingClip(r.scene, r.ids, r.acting, r.options)
        : buildFightClip(r.scene, r.a, r.b, r.combo, r.options);
}

const fxItems = (f: FightClip['frames'][number]): SceneDrawable[] =>
    f.fx.map((s) => ({
        key: s.key,
        d: s.d,
        fill: s.fill,
        stroke: s.stroke,
        strokeWidth: s.strokeWidth,
        ...(s.opacity !== undefined ? { opacity: s.opacity } : {}),
    }));

function bakeScene(clip: FightClip): BakedClip {
    const base = renderScene(clip.base, 'set', clip.near);
    const over = renderScene(clip.base, 'over', clip.near);
    const W = base.width;
    const H = base.height;
    const px = (FRAME_W * SCENE_PX) / W;
    const pixelWidth = FRAME_W * SCENE_PX;
    const opts = { toneCell: TONE_PX / px };
    return {
        meta: {
            width: W * px,
            height: H * px,
            count: clip.frames.length,
            fps: clip.fps,
            hits: clip.hits,
            fullFrom: clip.fullFrom,
        },
        base: base.items.length ? sceneSvg(base, pixelWidth, opts) : null,
        over: over.items.length ? sceneSvg(over, pixelWidth, opts) : null,
        frame(i) {
            const f = clip.frames[i];
            const model = renderScene(f.scene, f.full ? 'all' : 'actors');
            const items = [...model.items, ...fxItems(f)];
            let b: Bounds = [0, 0, W, H];
            if (!f.full) {
                b = [Infinity, Infinity, -Infinity, -Infinity];
                let stroke = 0;
                for (const d of items) {
                    pathBounds(d.d, b);
                    stroke = Math.max(stroke, d.strokeWidth || 0);
                }
                const m = stroke / 2 + 2;
                b = Number.isFinite(b[0])
                    ? [
                          Math.max(0, Math.floor(b[0] - m)),
                          Math.max(0, Math.floor(b[1] - m)),
                          Math.min(W, Math.ceil(b[2] + m)),
                          Math.min(H, Math.ceil(b[3] + m)),
                      ]
                    : [0, 0, 1, 1];
            }
            const view = [b[0], b[1], Math.max(1, b[2] - b[0]), Math.max(1, b[3] - b[1])] as const;
            return {
                svg: sceneSvg({ ...model, items }, pixelWidth, { ...opts, view }),
                box: [
                    (view[0] + f.shake[0]) * px,
                    (view[1] + f.shake[1]) * px,
                    view[2] * px,
                    view[3] * px,
                ],
            };
        },
    };
}

function bakeCharacter(r: CharacterClipRecipe): BakedClip {
    const wanted = r.steps ? stepsSeconds(r.steps) : r.acting.seconds;
    const seconds = Math.min(LONG_SECONDS, Math.max(ACTING_SECONDS.min, wanted));
    const { n, fps } = actTiming(seconds);
    const timed = { ...r.acting, seconds };
    const seed = hashId(r.character.id);
    const own = r.steps && sequenceTrack(r.character, timed, r.steps, n, seconds, seed);
    const face = own?.face ?? faceTracks(timed, n, fps, seeded(seed), r.character.face, null);
    const now = (i: number) => own?.moments[i] ?? { acting: timed, beat: { i, n, seconds, seed } };
    // the hair blows on top of the character's own wind, its way (Effects tab)
    const wind = { base: r.character.effects?.wind ?? 0, dir: r.character.effects?.windDir ?? 0 };
    // on its own the character walks or runs on the spot (there is no floor to cross)
    const at = (i: number): Character =>
        actCharacter(r.character, now(i).acting, face[i], now(i).beat, wind, own?.body[i]);
    // the views of a dozen frames; every frame for steps, jumps and kicks, whose far reach lasts a frame or two
    const far = (r.steps ?? [r.acting]).some((s) => reachesFar(s.posture));
    const step = far ? 1 : Math.max(1, Math.floor(n / 12));
    const sampled: number[] = [];
    for (let i = 0; i < n; i += step) sampled.push(i);
    // motion lines of a combo, in the camera's view of the character
    const view = viewMatrix(r.camera);
    const effects = (i: number, height: number) => {
        const k = FX_HEIGHT / height;
        const shapes = soloFx(
            r.character.body,
            now(i).acting,
            now(i).beat,
            (p) => {
                const q = project(view, p);
                return [q[0] * k, q[1] * k];
            },
            FX_HEIGHT,
        );
        return shapes.length ? `<g transform="scale(${1 / k})">${fxSvg(shapes)}</g>` : '';
    };
    return figureClip(at, n, fps, r.camera, sampled, effects);
}

/** Keyed poses (pro animation phase 5): each drawing is the track's pose at its time, the face as it is. */
function bakeKeys(r: CharacterKeysClipRecipe): BakedClip {
    const seconds = clampSeconds(r.track.seconds);
    const { n, fps } = actTiming(seconds);
    // the first drawing is 0 s and the last the clip's end, so a key on the end is reached
    const timeOf = (i: number) => (i * seconds) / (n - 1);
    const at = (i: number): Character => {
        const pose = samplePoseTrack(r.track, timeOf(i), r.stepped) ?? r.character.rig.pose;
        return { ...r.character, rig: { ...r.character.rig, pose } };
    };
    // a pose reaches furthest on its keys; every third frame in between
    const sampled = new Set<number>();
    for (let i = 0; i < n; i += 3) sampled.add(i);
    for (const k of r.track.keys) sampled.add(Math.round((k.t * (n - 1)) / seconds));
    return figureClip(at, n, fps, r.camera, [...sampled]);
}

/**
 * One character alone, frame `i` = `at(i)`: one frame for the whole clip (the figure must not jump), the views of
 * the `sampled` frames with a little margin.
 */
function figureClip(
    at: (i: number) => Character,
    n: number,
    fps: number,
    camera: CharacterCamera,
    sampled: number[],
    /** drawn over the figure on frame `i`, `height` = the frame's height in rig units */
    effects?: (i: number, height: number) => string,
): BakedClip {
    const u: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
    for (const i of sampled) {
        const [x, y, w, h] = renderCharacter(at(i), camera).viewBox;
        u[0] = Math.min(u[0], x);
        u[1] = Math.min(u[1], y);
        u[2] = Math.max(u[2], x + w);
        u[3] = Math.max(u[3], y + h);
    }
    const m = (u[3] - u[1]) * 0.04;
    const view = [u[0] - m, u[1] - m, u[2] - u[0] + 2 * m, u[3] - u[1] + 2 * m] as const;
    const width = view[2] * PX_PER_CM;
    const height = view[3] * PX_PER_CM;
    return {
        meta: { width, height, count: n, fps, hits: [], fullFrom: n },
        base: null,
        over: null,
        frame: (i) => {
            const svg = characterSvg(renderCharacter(at(i), camera), Math.round(height), {
                view,
                toneCell: TONE_PX / PX_PER_CM,
            });
            const over = effects?.(i, view[3]) ?? '';
            return { svg: svg.replace('</svg>', `${over}</svg>`), box: [0, 0, width, height] };
        },
    };
}

/** The drawings of a recipe, frame by frame (null when it no longer fits its scene). */
export function bakeClip(r: ClipRecipe): BakedClip | null {
    if (r.kind === 'character') return bakeCharacter(r);
    if (r.kind === 'keys') return bakeKeys(r);
    const clip = bakeSceneRecipe(r);
    return clip && clip.frames.length ? bakeScene(clip) : null;
}
