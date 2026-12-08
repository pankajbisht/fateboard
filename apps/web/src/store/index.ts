import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { createCanvasSlice } from './slices/createCanvasSlice.ts';
import { createUISlice } from './slices/createUiSlice.ts';
import { createLayersSlice } from './slices/createLayersSlice.ts';
import { createPageSlice } from './slices/createPageSlice.ts';
import { createPagesSlice } from './slices/createPagesSlice.ts';
import { createBackgroundSlice } from './slices/createBackgroundSlice.ts';
import { createCommandSlice } from './slices/createCommandSlice.ts';
import { createBrushSlice } from './slices/createBrushSlice.ts';
import { createShapeStyleSlice } from './slices/createShapeStyleSlice.ts';
import { createUndoRedoSlice } from './slices/createUndoRedoSlice.ts';
import { createTransformSlice } from './slices/createTransformSlice.ts';
import { createShapeSlice } from './slices/createShapeSlice.ts';
import { createTextSlice } from './slices/createTextSlice.ts';
import { createBackgroundColor } from './slices/createBackgroundColor.ts';
import { createContextMenu } from './slices/createContextMenu.ts';
import { createSettingSlice } from './slices/createSettingSlice.ts';
import { advanceOperationSlice } from './slices/advanceOperationSlice.ts';
import { createNodeEditorSlice } from './slices/createNodeEditorSlice.ts';
import { createFilterSlice } from './slices/createFilterSlice.ts';
import { createTemplateSlice } from './slices/templateSlice.ts';
// import { withLogger } from './middleware/withLogger.ts';
import { createNotebookSlice } from './slices/createNotebookSlice.ts';
import { createDialogSlice } from './slices/createDialogSlice.ts';
import { createDrawingToolsSlice } from './slices/createDrawingToolsSlice.ts';
import { createPaintToolsSlice } from './slices/createPaintToolsSlice.ts';
import { createSymmetrySlice } from './slices/createSymmetrySlice.ts';
import { createGeneratorSlice } from './slices/createGeneratorSlice.ts';
import { createMacroSlice } from './slices/createMacroSlice.ts';
import { createPageLayersSlice } from './slices/createPageLayersSlice.ts';
import { createDocumentSlice } from './slices/createDocumentSlice.ts';
import { createComicSlice } from './slices/createComicSlice.ts';
import { createNotesSlice } from './slices/createNotesSlice.ts';
import { createTimelineSlice } from './slices/createTimelineSlice.ts';
import { createPoseSlice } from './slices/createPoseSlice.ts';
import { createCurvesSlice } from './slices/createCurvesSlice.ts';
import { createCelsSlice } from './slices/createCelsSlice.ts';
import { createRigSlice } from './slices/createRigSlice.ts';
import { createCharacterSlice } from './slices/createCharacterSlice.ts';
import { createCharacterKeysSlice } from './slices/createCharacterKeysSlice.ts';
import { createSceneSlice } from './slices/createSceneSlice.ts';
import { createPropsSlice } from './slices/createPropsSlice.ts';
import { createScenePropsSlice } from './slices/createScenePropsSlice.ts';
import { createFightSlice } from './slices/createFightSlice.ts';
import { createSoloComboSlice } from './slices/createSoloComboSlice.ts';
import { createClipboardSlice } from './slices/createClipboardSlice.ts';
import { createAudioSlice } from './slices/createAudioSlice.ts';
import { createCameraSlice } from './slices/createCameraSlice.ts';
import { createDiagramSlice } from './slices/createDiagramSlice.ts';
import { createTableSlice } from './slices/createTableSlice.ts';
import { createSharedStylesSlice } from './slices/createSharedStylesSlice.ts';
import { createUserFontsSlice } from './slices/createUserFontsSlice.ts';
import { createFindTextSlice } from './slices/createFindTextSlice.ts';
import { createTextPathSlice } from './slices/createTextPathSlice.ts';
import { createGroupEditSlice } from './slices/createGroupEditSlice.ts';
import { createRulerGuidesSlice } from './slices/createRulerGuidesSlice.ts';
import { createObjectStyleSlice } from './slices/createObjectStyleSlice.ts';
import { createCropSlice } from './slices/createCropSlice.ts';
import { createPageTemplatesSlice } from './slices/createPageTemplatesSlice.ts';
import { createPaintStackSlice } from './slices/createPaintStackSlice.ts';
import { createComponentsSlice } from './slices/createComponentsSlice.ts';
import { createAnimationSlice } from './slices/createAnimationSlice.ts';

export const combinedSlice = (set, get, store) => ({
    ...createCanvasSlice(set, get, store),
    ...createBrushSlice(set, get, store),
    ...createUISlice(set, get, store),
    ...createLayersSlice(set, get, store),
    ...createPageSlice(set, get, store),
    ...createPagesSlice(set, get, store),
    ...createBackgroundSlice(set, get, store),
    ...createCommandSlice(set, get, store),
    ...createShapeStyleSlice(set, get, store),
    ...createUndoRedoSlice(set, get, store),
    ...createTransformSlice(set, get, store),
    ...createShapeSlice(set, get, store),
    ...createTextSlice(set, get, store),
    ...createBackgroundColor(set, get, store),
    ...createContextMenu(set, get, store),
    ...createSettingSlice(set, get, store),
    ...advanceOperationSlice(set, get, store),
    ...createNodeEditorSlice(set, get, store),
    ...createFilterSlice(set, get, store),
    ...createTemplateSlice(set, get, store),
    ...createNotebookSlice(set, get, store),
    ...createDialogSlice(set, get, store),
    ...createDrawingToolsSlice(set, get, store),
    ...createPaintToolsSlice(set, get, store),
    ...createSymmetrySlice(set, get, store),
    ...createGeneratorSlice(set, get, store),
    ...createMacroSlice(set, get, store),
    ...createPageLayersSlice(set, get, store),
    ...createDocumentSlice(set, get, store),
    ...createComicSlice(set, get, store),
    ...createNotesSlice(set, get, store),
    ...createTimelineSlice(set, get, store),
    ...createPoseSlice(set, get, store),
    ...createCurvesSlice(set, get, store),
    ...createCelsSlice(set, get, store),
    ...createRigSlice(set, get, store),
    ...createCharacterSlice(set, get, store),
    ...createCharacterKeysSlice(set, get, store),
    ...createSceneSlice(set, get, store),
    ...createPropsSlice(set, get, store),
    ...createScenePropsSlice(set, get, store),
    ...createFightSlice(set, get, store),
    ...createSoloComboSlice(set, get, store),
    ...createClipboardSlice(set, get, store),
    ...createAudioSlice(set, get, store),
    ...createCameraSlice(set, get, store),
    ...createDiagramSlice(set, get, store),
    ...createTableSlice(set, get, store),
    ...createPageTemplatesSlice(set, get, store),
    ...createCropSlice(set, get, store),
    ...createObjectStyleSlice(set, get, store),
    ...createRulerGuidesSlice(set, get, store),
    ...createGroupEditSlice(set, get, store),
    ...createUserFontsSlice(set, get, store),
    ...createFindTextSlice(set, get, store),
    ...createTextPathSlice(set, get, store),
    ...createSharedStylesSlice(set, get, store),
    ...createPaintStackSlice(set, get, store),
    ...createComponentsSlice(set, get, store),
    ...createAnimationSlice(set, get, store),
});

// Vite's own mode flag: 'development' (dev server), 'test' (vitest), 'production' (build).
// `process` is Node-only and not in the browser type set.
const isDev = import.meta.env.MODE === 'development';

/** Full store state: the merge of every slice (later spreads win, see docs/STATE.md). */
export type StoreState = ReturnType<typeof combinedSlice>;

export const useStore = create<StoreState>()(
    devtools((set, get, store) => combinedSlice(set, get, store), {
        name: 'DesignEditorStore',
        enabled: isDev,
    }),
);

// Proper RootState type inferred from the created store
export type RootState = StoreState;
export type UseStore = typeof useStore;
