/**
 * Drawing scale of a character on the page: px per cm, before the page / zoom creation scale
 * (lib/canvas/creationScale). A fixed scale keeps sizes true: a child is smaller than an adult, and a changed body
 * changes size on Update. Pure (character clips are baked in a worker, docs/COMBAT_PACK.md §10).
 */
export const PX_PER_CM = 2.2;
