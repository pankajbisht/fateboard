/**
 * The storage layer: the only module the app imports for persistence (`@/lib/storage`).
 *
 *   app (slices, panels)  ->  domain stores (projectStorage, settingsStorage, localList, flags)
 *                         ->  contracts (./types: KeyValueBackend, SyncKeyValue, LegacySource)
 *                         ->  adapters (./adapters: opendb IndexedDB, opendb localStorage, memory)
 *
 * The wiring below is the one place that picks a library. To change it (another library, a server
 * sync), write an adapter that implements the contract and swap it here.
 * `src/__tests__/storageBoundary.test.ts` keeps opendb-store and the browser storage APIs inside
 * this folder.
 */
import { createLegacyIndexedDbSource } from './adapters/legacyIndexedDb';
import { createMemoryBackend } from './adapters/memory';
import { createOpendbBackend } from './adapters/opendbIndexed';
import { createOpendbSyncStore } from './adapters/opendbLocal';
import { createProjectStorage } from './projectStorage';
import { createSettingsStorage } from './settingsStorage';
import { createUiPrefsStorage } from './uiPrefs';
import { createPropStorage } from './propStorage';
import { createComboStorage } from './comboStorage';
import { createSoloComboStorage } from './soloComboStorage';
import { createCharacterStorage } from './characterStorage';
import { createSceneStorage } from './sceneStorage';
import type { KeyValueBackend } from './types';
import { createErrorLogStorage } from './errorLogStorage';
import { createClipStorage } from './clipStorage';
import { createPageTemplateStorage } from './pageTemplateStorage';
import { createUserFontStorage } from './userFontStorage';
import { EDITOR_LOCK, createEditorTabs } from './editorTabs';

/** IndexedDB database of the opendb store (projects). */
export const PROJECT_DATABASE = 'fateboard-data';
/** The hand-written IndexedDB layout before opendb-store 3: adopted once, then deleted. */
const LEGACY_DATABASE = { database: 'fateboard', store: 'kv' };

const preferences = createOpendbSyncStore();

export const projectStorage = createProjectStorage(() =>
    typeof indexedDB !== 'undefined'
        ? {
              backend: createOpendbBackend({ database: PROJECT_DATABASE }),
              legacy: createLegacyIndexedDbSource(LEGACY_DATABASE),
              prefs: preferences,
          }
        : // jsdom / no IndexedDB: works for the session, nothing is kept
          { backend: createMemoryBackend(), legacy: null, prefs: preferences },
);

export const settingsStorage = createSettingsStorage(() => preferences);

/** View preferences per browser (dock sizes, overlays): not part of any document. */
export const uiPrefsStorage = createUiPrefsStorage(() => preferences);

/** The local error log (lib/errorLog): this browser only. */
export const errorLogStorage = createErrorLogStorage(() => preferences);

let characterBackend: KeyValueBackend | null = null;
/** Character Studio library + draft, in the project database (memory in tests / without IndexedDB). */
const projectBackend = () =>
    (characterBackend ??=
        typeof indexedDB !== 'undefined'
            ? createOpendbBackend({ database: PROJECT_DATABASE })
            : createMemoryBackend());
export const characterStorage = createCharacterStorage(projectBackend);
/** Scene Studio draft, in the same project database. */
export const sceneStorage = createSceneStorage(projectBackend);
/** Scene Objects: the user's own props (imported SVG / PNG), in the same project database. */
export const propStorage = createPropStorage(projectBackend);
/** Library clipboard items (docs/LIBRARY.md), in the same project database. */
export const clipStorage = createClipStorage(projectBackend);
/** Fight combos: the user's own sequences of exchanges, in the same project database. */
export const comboStorage = createComboStorage(projectBackend);
/** Solo combos: one fighter's move sequences. */
export const soloComboStorage = createSoloComboStorage(projectBackend);
/** My templates: saved pages, in the same project database. */
export const pageTemplateStorage = createPageTemplateStorage(projectBackend);
/** Fonts the user added, in the same project database. */
export const userFontStorage = createUserFontStorage(projectBackend);

/**
 * One editor tab saves the project at a time (BUG-163). Only in a real browser window: Node and jsdom
 * (unit tests) keep every "tab" saving, so tests never share the app's lock.
 */
export const editorTabs = createEditorTabs(() =>
    typeof window !== 'undefined' &&
    typeof window.navigator?.locks?.request === 'function' &&
    typeof BroadcastChannel === 'function'
        ? {
              locks: window.navigator.locks,
              channel: () => new BroadcastChannel(EDITOR_LOCK),
          }
        : {},
);

export type { KeyValueBackend, LegacySource, SyncKeyValue } from './types';
export {
    CLAIM_TIMEOUT_MS,
    EDITOR_LOCK,
    createEditorTabs,
    type EditorTabs,
    type EditorTabsEnv,
    type YieldHandler,
} from './editorTabs';
export { createMemoryBackend, createMemorySyncStore } from './adapters/memory';
export {
    LEGACY_DRAW_KEY,
    PROJECT_KEY,
    RESCUE_KEY,
    RESCUE_MAX_CHARS,
    UNREADABLE_KEY,
    createProjectStorage,
    type ProjectDoc,
    type ProjectStorage,
    type StoredBoard,
} from './projectStorage';
export {
    CANVAS_SIZE_PENDING_KEY,
    SETTINGS_KEY,
    createSettingsStorage,
    type SettingsStorage,
} from './settingsStorage';
export { UI_PREFS_KEY, createUiPrefsStorage, type UiPrefsStorage } from './uiPrefs';
export {
    CHARACTER_DRAFT_KEY,
    CHARACTER_LIBRARY_KEY,
    createCharacterStorage,
    type CharacterStorage,
} from './characterStorage';
export {
    SCENE_DRAFT_KEY,
    SCENE_LIBRARY_KEY,
    createSceneStorage,
    type SceneStorage,
} from './sceneStorage';
export { readLocalList, writeLocalList } from './localList';
export { readSessionFlag, writeSessionFlag } from './sessionFlags';
export { createLatestWriter } from './latestWriter';
export { keepStoredData, isStoredDataKept } from './keepStoredData';
export { ERROR_LOG_KEY, type ErrorLogEntry } from './errorLogStorage';
export { CLIP_LIBRARY_KEY, type ClipStorage } from './clipStorage';
