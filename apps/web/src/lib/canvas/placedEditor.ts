/**
 * A character or scene placed from the Character Studio, which double-click and the context menu reopen. Reads only
 * the data keys, so the canvas does not load the studio code to ask.
 */
export function placedKind(obj: unknown): 'character' | 'scene' | null {
    const o = obj as { characterData?: unknown; sceneData?: unknown; _locked?: boolean } | null;
    if (!o || o._locked) return null;
    return o.sceneData ? 'scene' : o.characterData ? 'character' : null;
}
