import { CAMERA_MOVES, type CameraMoveId } from '@/scene/camera/moves';
import { Select } from '../../atoms/Select';

/** How the camera moves through a clip; "close in on each hit" only where there are hits. */
export function CameraMoveSelect({
    value,
    onChange,
    hits = false,
}: {
    value: CameraMoveId | undefined;
    onChange: (v: CameraMoveId | undefined) => void;
    hits?: boolean;
}) {
    return (
        <Select<CameraMoveId | ''>
            aria-label="Camera in the clip"
            value={value ?? ''}
            onChange={(v) => onChange(v || undefined)}
            options={[
                { value: '', label: 'Camera holds still' },
                ...CAMERA_MOVES.filter((m) => hits || m.id !== 'impacts').map((m) => ({
                    value: m.id,
                    label: m.name,
                })),
            ]}
        />
    );
}

export default CameraMoveSelect;
