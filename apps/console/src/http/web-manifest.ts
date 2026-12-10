/**
 * The console's web app manifest (#7021): what lets a phone or a desktop
 * browser install the console as an app of its own, with its own icon and no
 * browser bars. Served at `/manifest.webmanifest` (server.ts) and linked from
 * every page's head (`PAGE_HEAD` in app-shell.ts).
 *
 * There is no service worker. Chrome and Safari install a page with a
 * manifest and none, and the console's pages are live data that must not be
 * kept offline (#6872), so nothing here caches a page.
 */

/** The body's colour (web/styles/base.css): what an installed app paints before its first page and behind the status bar. */
export const APP_BACKGROUND = "#0b0a0d";

/** Where the manifest is served. */
export const MANIFEST_PATH = "/manifest.webmanifest";

/** Each icon the manifest names, by the address server.ts serves it at. */
export const MANIFEST_ICONS = [
  { src: "/assets/mark.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/assets/mark-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/assets/mark-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
] as const;

/** The manifest as JSON. It names no address but the console's own, so it is the same on staging, production and a laptop. */
export function webManifest(): string {
  return JSON.stringify({
    id: "/",
    name: "Frapp Console",
    short_name: "Console",
    description: "The Frapp team's developer console.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: APP_BACKGROUND,
    theme_color: APP_BACKGROUND,
    icons: MANIFEST_ICONS,
  });
}
