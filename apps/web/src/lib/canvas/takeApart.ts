import type * as fabric from 'fabric';
import { hasEditableArt } from './arrange';

type Ask = (o: { title: string; message: string; confirmLabel: string }) => Promise<boolean>;

/** Asks before Ungroup takes apart a prop, character or scene (BUG-276); null = nothing to ask. */
export function askBeforeTakingApart(groups: fabric.Group[], ask: Ask): Promise<boolean> | null {
    if (!groups.some(hasEditableArt)) return null;
    return ask({
        title: 'Ungroup this art?',
        message:
            'It becomes plain shapes: its options (pose, variant, colours, time of day) will no longer apply.',
        confirmLabel: 'Ungroup',
    });
}
