/**
 * Largest outside file that is read, per kind (BUG-161). Photos are downscaled later, so their limit
 * only stops a file that would exhaust the tab while being read; SVG is stored as written.
 * Saved projects (`fabric-json`) have no limit: refusing someone's own work would lose it.
 */
const LIMIT_MB: Partial<Record<string, number>> = { image: 100, svg: 20, pdf: 200, psd: 500 };

/** Why `file` is not opened, or null when it may be read. */
export function tooLargeMessage(file: File, type: string): string | null {
    const limit = LIMIT_MB[type];
    if (!limit || file.size <= limit * 1024 * 1024) return null;
    return `"${file.name}" is larger than ${limit} MB, the most this kind of file can be. Save a smaller copy and open that.`;
}
