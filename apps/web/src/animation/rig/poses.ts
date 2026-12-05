/**
 * Pose library of a cut-out rig (ROADMAP F4 item 9d). A pose is how far each bone is turned from its rest, by
 * bone id (`animId`), so it still fits after the rig's rest pose is edited. Saved on the page (`canvas.rigPoses`).
 * Mirroring swaps the turns of left / right bones (by their names: "Left arm" ↔ "Right arm", "arm.L" ↔ "arm.R")
 * and turns everything the other way.
 */
export interface RigPose {
    id: string;
    name: string;
    /** bone id → degrees from its rest angle */
    turns: Record<string, number>;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const newPoseId = () =>
    `P${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A safe pose list from anything (a file, an old page). */
export function normalizePoses(input: unknown): RigPose[] {
    if (!Array.isArray(input)) return [];
    const out: RigPose[] = [];
    const seen = new Set<string>();
    for (const raw of input) {
        if (!raw || typeof raw !== 'object') continue;
        const r = raw as Record<string, unknown>;
        if (typeof r.id !== 'string' || !r.id || seen.has(r.id)) continue;
        const turns: Record<string, number> = {};
        if (r.turns && typeof r.turns === 'object')
            for (const [k, v] of Object.entries(r.turns)) if (finite(v)) turns[k] = v;
        seen.add(r.id);
        out.push({
            id: r.id,
            name: typeof r.name === 'string' && r.name ? r.name.slice(0, 80) : 'Pose',
            turns,
        });
    }
    return out;
}

const SIDES: [RegExp, string][] = [
    [/\bleft\b/i, 'right'],
    [/\bright\b/i, 'left'],
    [/([._\s-])L$/, '$1R'],
    [/([._\s-])R$/, '$1L'],
];

/** The name of the bone on the other side ("Left arm" → "Right arm"), or null. Keeps the word's case. */
export function otherSide(name: string): string | null {
    for (const [re, to] of SIDES) {
        const m = re.exec(name);
        if (!m) continue;
        if (to.startsWith('$')) return name.replace(re, to);
        const word = m[0];
        const swapped =
            word === word.toUpperCase()
                ? to.toUpperCase()
                : word[0] === word[0].toUpperCase()
                  ? to[0].toUpperCase() + to.slice(1)
                  : to;
        return name.slice(0, m.index) + swapped + name.slice(m.index + word.length);
    }
    return null;
}

/**
 * The mirrored turns: a bone with a counterpart (by name) takes the counterpart's turn, and every turn goes the
 * other way.
 */
export function mirrorTurns(
    turns: Record<string, number>,
    nameOf: (id: string) => string | undefined,
    idOfName: (name: string) => string | undefined,
): Record<string, number> {
    const out: Record<string, number> = {};
    for (const id of Object.keys(turns)) {
        const name = nameOf(id);
        const other = name ? otherSide(name) : null;
        const pair = other ? idOfName(other) : undefined;
        const from = pair && pair in turns ? turns[pair] : turns[id];
        out[id] = from === 0 ? 0 : -from;
    }
    return out;
}
