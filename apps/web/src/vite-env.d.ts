/// <reference types="vite/client" />

interface ImportMetaEnv {
    /** Public site origin, e.g. `https://www.example.com` (canonical, Open Graph, sitemap). Required for builds. */
    readonly VITE_SITE_URL?: string;
}
