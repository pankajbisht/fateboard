import {
    ComponentBarConfig,
    EditBarConfig,
    GroupBarConfig,
    LinkBarConfig,
    LockBarConfig,
    PlacedBarConfig,
    StyleBarConfig,
} from './toolbars';

export const contextMenuRegistry = [
    ...PlacedBarConfig,
    { type: 'divider' },
    ...EditBarConfig,
    { type: 'divider' },
    ...StyleBarConfig,
    { type: 'divider' },
    ...LinkBarConfig,
    ...ComponentBarConfig,
    { type: 'divider' },
    ...GroupBarConfig,
    { type: 'divider' },
    ...LockBarConfig,
];
