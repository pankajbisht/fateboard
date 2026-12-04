import {
    CanvasKeysConfig,
    ComponentBarConfig,
    EditBarConfig,
    FileBarConfig,
    GroupBarConfig,
    LinkBarConfig,
    LockBarConfig,
    StyleBarConfig,
    ToolBarConfig,
    TextBarConfig,
    UndoRedoBarConfig,
    ZoomBarConfig,
} from './toolbars';

export const commandRegistry = [
    ...ToolBarConfig,
    ...FileBarConfig,
    ...EditBarConfig,
    ...StyleBarConfig,
    ...LinkBarConfig,
    ...ComponentBarConfig,
    ...GroupBarConfig,
    ...LockBarConfig,
    ...ZoomBarConfig,
    ...UndoRedoBarConfig,
    ...TextBarConfig,
    ...CanvasKeysConfig,
];
