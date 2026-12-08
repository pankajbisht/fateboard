import { Icon } from '@/components/atoms/Icon';
import { placedKind } from '@/lib/canvas/placedEditor';
import { useStore } from '@store';

const selected = () => placedKind(useStore.getState().canvas?.getActiveObject());

/** Right-click on a placed character or scene: reopen it in the studio (double-click does the same). */
export const PlacedBarConfig = [
    {
        id: 'edit-character',
        label: 'Edit character',
        icon: <Icon name="character" />,
        when: () => selected() === 'character',
        onClick: () => void useStore.getState().openCharacterStudio(),
    },
    {
        id: 'edit-scene',
        label: 'Edit scene',
        icon: <Icon name="character" />,
        when: () => selected() === 'scene',
        onClick: () => void useStore.getState().openSceneStudio(),
    },
];
