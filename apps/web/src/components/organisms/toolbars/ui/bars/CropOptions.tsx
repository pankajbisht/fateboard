import { useEffect, useState } from 'react';
import { useStore } from '@store';
import Button from '@/components/atoms/Button';
import { GlowDivider } from '@/components/atoms/GlowDivider';
import { Bar, BarSelect, Hint } from './drawToolParts';

/** undefined = drag freely, null = the whole picture */
const RATIOS = {
    Free: undefined,
    'Whole picture': null,
    '1:1': 1,
    '4:5': 4 / 5,
    '3:4': 3 / 4,
    '4:3': 4 / 3,
    '3:2': 3 / 2,
    '16:9': 16 / 9,
    '9:16': 9 / 16,
} as const;
type Ratio = keyof typeof RATIOS;

/** Shown while a picture is cropped: shape of the crop, Done (Enter) and Cancel (Escape). */
export function CropOptions() {
    const setRatio = useStore((s) => s.setImageCropRatio);
    const end = useStore((s) => s.endImageCrop);
    const [shape, setShape] = useState<Ratio>('Free');

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Enter' && e.key !== 'Escape') return;
            if ((e.target as HTMLElement).closest?.('input, textarea, button, [role="listbox"]'))
                return;
            e.preventDefault();
            e.stopPropagation(); // Escape must not also clear the selection
            end(e.key === 'Enter');
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [end]);

    return (
        <Bar label="Crop" icon="crop">
            <GlowDivider />
            <BarSelect<Ratio>
                label="Crop shape"
                value={shape}
                onChange={(key) => {
                    setShape(key);
                    const ratio = RATIOS[key];
                    if (ratio !== undefined) setRatio(ratio);
                }}
                options={(Object.keys(RATIOS) as Ratio[]).map((value) => ({ value, label: value }))}
            />
            <Button size="sm" variant="ghost" onClick={() => end(false)}>
                Cancel
            </Button>
            <Button size="sm" onClick={() => end()}>
                Done
            </Button>
            <Hint>
                Drag an edge to crop, drag the picture to move it inside. Nothing is cut away: crop
                again any time.
            </Hint>
        </Bar>
    );
}
