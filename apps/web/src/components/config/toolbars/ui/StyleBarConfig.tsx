import { Icon } from '@/components/atoms/Icon';
import { shortcut } from '@/lib/utils/isMac';
import { useStore } from '@/store';
import type { SimilarBy } from '@/lib/objectStyle';

type Ctx = { get: typeof useStore.getState };
const hasSelection = () => useStore.getState().hasSelection;

const similar = (by: SimilarBy, label: string) => ({
    id: `select-same-${by}`,
    label,
    title: label,
    description: `${label} on this page`,
    shortcut: undefined,
    icon: <Icon name="arrow-pointer" />,
    when: hasSelection,
    onClick: () => useStore.getState().selectSimilar(by),
    handler: ({ get }: Ctx) => get().selectSimilar(by),
});

/** Copy / paste style (Figma's keys) and select similar: right-click menu and command palette. */
export const StyleBarConfig = [
    {
        id: 'copy-style',
        label: 'Copy style',
        title: 'Copy the look of the selected object',
        description: 'Copy fill, stroke, effects and text settings',
        shortcut: shortcut('⌘⌥C', 'Ctrl+Alt+c'),
        icon: <Icon name="copy" />,
        when: hasSelection,
        onClick: () => useStore.getState().copyObjectStyle(),
        handler: ({ get }: Ctx) => get().copyObjectStyle(),
    },
    {
        id: 'paste-style',
        label: 'Paste style',
        title: 'Give the selection the copied look',
        description: 'Apply the copied fill, stroke, effects and text settings',
        shortcut: shortcut('⌘⌥V', 'Ctrl+Alt+v'),
        icon: <Icon name="paste" />,
        when: () => hasSelection() && !!useStore.getState().copiedStyle,
        onClick: () => useStore.getState().pasteObjectStyle(),
        handler: ({ get }: Ctx) => get().pasteObjectStyle(),
    },
    similar('fill', 'Select same fill'),
    similar('stroke', 'Select same stroke'),
    similar('font', 'Select same font'),
];
