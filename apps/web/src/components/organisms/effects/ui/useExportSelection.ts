import { useState } from 'react';
import { useStore } from '@store';

/** Export › "Only the selection": on / off, and a key that changes with the selection (the preview redraws). */
export function useExportSelection() {
    const [selectionOnly, setSelectionOnly] = useState(false);
    const selected = useStore((s) => (selectionOnly ? s.selectedLayerIds.join() : ''));
    return { selectionOnly, setSelectionOnly, selectionKey: `${selectionOnly}:${selected}` };
}
