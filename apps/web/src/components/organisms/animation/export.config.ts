/** Video export choices of the Animation panel. */
export const EXPORT_SIZES = [
    { id: 'canvas', label: 'Canvas size', w: 0, h: 0 },
    { id: '720', label: '1280 × 720 (HD)', w: 1280, h: 720 },
    { id: '1080', label: '1920 × 1080 (Full HD)', w: 1920, h: 1080 },
    { id: '1440', label: '2560 × 1440 (QHD)', w: 2560, h: 1440 },
    { id: '2160', label: '3840 × 2160 (4K)', w: 3840, h: 2160 },
    { id: 'vertical', label: '1080 × 1920 (Reels / Shorts / TikTok)', w: 1080, h: 1920 },
    { id: 'portrait', label: '1080 × 1350 (Portrait 4:5)', w: 1080, h: 1350 },
    { id: 'square', label: '1080 × 1080 (Square)', w: 1080, h: 1080 },
];

/** One page, or every page as scenes joined by a transition (ROADMAP F4 8b). */
export const SCENE_OPTIONS = [
    { value: 'page' as const, label: 'This page' },
    { value: 'cut' as const, label: 'All pages (cut)' },
    { value: 'fade' as const, label: 'All pages (fade)' },
    { value: 'slide' as const, label: 'All pages (slide)' },
];

/** How the board fits a size of other proportions. */
export const EXPORT_FITS = [
    { value: 'contain' as const, label: 'Fit (whole board, bars)' },
    { value: 'cover' as const, label: 'Fill (crop the edges)' },
];

export const EXPORT_QUALITY = [
    { id: 'low', label: 'Low (2.5 Mbps)', bps: 2_500_000 },
    { id: 'medium', label: 'Medium (6 Mbps)', bps: 6_000_000 },
    { id: 'high', label: 'High (12 Mbps)', bps: 12_000_000 },
    { id: 'ultra', label: 'Ultra (25 Mbps)', bps: 25_000_000 },
];

export const EXPORT_FPS = [24, 30, 60].map((f) => ({ value: f, label: `${f} fps` }));

/** GIF: small sizes (the file grows with every pixel) and frame rates GIF delays can hold (1/100 s). */
export const GIF_WIDTHS = [320, 480, 640, 800].map((w) => ({
    value: w,
    label: `${w} px wide${w === 320 ? ' (small)' : w === 800 ? ' (large)' : ''}`,
}));
export const GIF_FPS = [10, 12, 15, 20, 25].map((f) => ({ value: f, label: `${f} fps` }));
