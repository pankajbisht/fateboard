import {
    AlignCenterHorizontal,
    AlignCenterVertical,
    AlignEndHorizontal,
    AlignEndVertical,
    AlignHorizontalSpaceBetween,
    AlignStartHorizontal,
    AlignStartVertical,
    AlignVerticalSpaceBetween,
    type Copy,
} from 'lucide-react';
import type { useArrangeCan } from '@/hooks/useArrangeState';
import type { Translate } from '@/lib/i18n/i18n';
import type { useStore } from '@store';
import type { AlignKey, LayerItem as Layer } from '@/store/slices/createLayersSlice';
import { KEYS } from './layerKeys';

// The menu and toolbar tables of LayersPanel.

export const BLEND_MODES: [string, string][] = [
    ['source-over', 'Normal'],
    ['multiply', 'Multiply'],
    ['screen', 'Screen'],
    ['overlay', 'Overlay'],
    ['darken', 'Darken'],
    ['lighten', 'Lighten'],
    ['color-dodge', 'Color dodge'],
    ['color-burn', 'Color burn'],
    ['hard-light', 'Hard light'],
    ['soft-light', 'Soft light'],
    ['difference', 'Difference'],
    ['exclusion', 'Exclusion'],
];

export const ALIGN_TOOLS: { key: AlignKey; english: string; Icon: typeof Copy; min: number }[] = [
    { key: 'align-left', english: 'Align left', Icon: AlignStartVertical, min: 1 },
    {
        key: 'align-hcenter',
        english: 'Align horizontal centers',
        Icon: AlignCenterVertical,
        min: 1,
    },
    { key: 'align-right', english: 'Align right', Icon: AlignEndVertical, min: 1 },
    { key: 'align-top', english: 'Align top', Icon: AlignStartHorizontal, min: 1 },
    {
        key: 'align-vcenter',
        english: 'Align vertical centers',
        Icon: AlignCenterHorizontal,
        min: 1,
    },
    { key: 'align-bottom', english: 'Align bottom', Icon: AlignEndHorizontal, min: 1 },
    {
        key: 'distribute-h',
        english: 'Distribute horizontally',
        Icon: AlignHorizontalSpaceBetween,
        min: 3,
    },
    {
        key: 'distribute-v',
        english: 'Distribute vertically',
        Icon: AlignVerticalSpaceBetween,
        min: 3,
    },
];

export interface MenuItem {
    label: string;
    shortcut?: string;
    onClick: () => void;
    disabled?: boolean;
    danger?: boolean;
    dividerBefore?: boolean;
}

type Deps = {
    t: Translate;
    layers: Layer[];
    store: ReturnType<typeof useStore.getState>;
    can: ReturnType<typeof useArrangeCan>;
};

/** The right-click menu of an object row. */
export function layerMenuItems(id: string | number, { t, layers, store, can }: Deps): MenuItem[] {
    const layer = layers.find((l) => l.id === id);
    return [
        {
            label: t('layers.duplicate', 'Duplicate'),
            shortcut: KEYS.duplicate,
            onClick: () => store.duplicateLayer(id),
        },
        { label: t('layers.copy', 'Copy'), shortcut: KEYS.copy, onClick: store.copy },
        {
            label: t('layers.paste', 'Paste'),
            shortcut: KEYS.paste,
            onClick: store.paste,
            disabled: !store.canPaste(),
        },
        {
            label: t('layers.group', 'Group'),
            shortcut: KEYS.group,
            onClick: () => store.groupLayers(),
            disabled: !can('group'),
            dividerBefore: true,
        },
        {
            label: t('layers.ungroup', 'Ungroup'),
            shortcut: KEYS.ungroup,
            onClick: store.ungroupSelected,
            disabled: !can('ungroup'),
        },
        {
            label: t('layers.toFront', 'Bring to front'),
            shortcut: KEYS.toFront,
            onClick: store.bringToFront,
            dividerBefore: true,
        },
        {
            label: t('layers.forward', 'Bring forward'),
            shortcut: KEYS.forward,
            onClick: store.bringForward,
        },
        {
            label: t('layers.backward', 'Send backward'),
            shortcut: KEYS.backward,
            onClick: store.sendBackward,
        },
        {
            label: t('layers.toBack', 'Send to back'),
            shortcut: KEYS.toBack,
            onClick: store.sendToBack,
        },
        {
            label: layer?.locked ? t('layers.unlock', 'Unlock') : t('layers.lock', 'Lock'),
            shortcut: layer?.locked ? KEYS.unlock : KEYS.lock,
            onClick: () => store.toggleLayerLock(id),
            dividerBefore: true,
        },
        {
            label: layer?.visible ? t('layers.hide', 'Hide') : t('layers.show', 'Show'),
            onClick: () => store.toggleVisibility(id),
        },
        { label: t('layers.solo', 'Show only this layer'), onClick: () => store.soloLayer(id) },
        { label: t('layers.showAll', 'Show all layers'), onClick: store.showAllLayers },
        {
            label: t('layers.deleteItem', 'Delete'),
            shortcut: KEYS.delete,
            onClick: () => store.removeLayer(),
            danger: true,
            dividerBefore: true,
        },
    ];
}
