import { createContext } from 'react';
import type { ClipRecipe } from '@/scene/clips/recipe';

/**
 * The Animate tab shows its clip in the studio's stage while it previews (docs/COMBAT_PACK.md §10): the tab sets the
 * recipe, the studio swaps the stage for `ClipPreview`; null puts the stage back.
 */
export const StudioPreview = createContext<(recipe: ClipRecipe | null) => void>(() => {});
