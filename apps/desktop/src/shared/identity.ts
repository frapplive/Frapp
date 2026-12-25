/**
 * Who this app is. Packaging gives the installer the same name, id and link
 * scheme (`electron-builder.yml`), and the web app spells the scheme again for
 * the page that opens this app (`apps/web/lib/desktop/bridge.ts`), because
 * neither can import from here; `identity.spec.ts` holds the three together.
 */
export const APP = {
  /** What the member sees: the window, the tray, the menus, notifications. */
  name: "Frapp",
  /** The OS's id for the app; Windows files notifications under it. */
  id: "live.frapp.desktop",
  /** The web app it opens. */
  origin: "https://app.frapp.live",
  /** The link scheme a browser sign-in comes back on (`auth-link.ts`). */
  authScheme: "frapp-desktop",
} as const;
