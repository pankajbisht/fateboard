/** A name every system accepts for a download (no path or control characters); "drawing" when nothing is left. */
export const sanitizeFileName = (name: unknown): string => {
    const cleaned = String(name || '')
        // eslint-disable-next-line no-control-regex -- control characters are what it removes
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^\.+/, '')
        .replace(/\.+$/, '')
        .slice(0, 100);

    return cleaned || 'drawing';
};
