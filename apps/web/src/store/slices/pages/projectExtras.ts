/** What a project file holds next to its pages: shared styles and components (each slice checks its own part). */
type Extras = {
    sharedStyles?: unknown[];
    componentDefs?: unknown[];
    loadSharedStyles?: (input: unknown) => void;
    loadComponents?: (input: unknown) => void;
};

/** For the file: only what there is. */
export function projectExtras(state: unknown): { styles?: unknown[]; components?: unknown[] } {
    const { sharedStyles, componentDefs } = state as Extras;
    return {
        ...(sharedStyles?.length ? { styles: sharedStyles } : {}),
        ...(componentDefs?.length ? { components: componentDefs } : {}),
    };
}

/** From a file (without them: the project has none). */
export function loadProjectExtras(state: unknown, file?: Record<string, unknown> | null): void {
    const { loadSharedStyles, loadComponents } = state as Extras;
    loadSharedStyles?.(file?.styles);
    loadComponents?.(file?.components);
}
