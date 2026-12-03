import {
    ComponentBarConfig,
    EditBarConfig,
    GroupBarConfig,
    LinkBarConfig,
    LockBarConfig,
    StyleBarConfig,
} from './toolbars';

export const contextMenuRegistry = [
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
