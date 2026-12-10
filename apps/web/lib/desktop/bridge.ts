/**
 * The web app's side of the desktop shell (ADR-29, `apps/desktop`).
 *
 * Inside the desktop app the shell's preload sets `window.frappDesktop`; in a
 * browser it is absent, and that is how this app tells the two apart. The
 * whole contract lives in `apps/desktop/src/shared/bridge.ts`. This file names
 * only the parts the web app calls, because one app can't import another.
 */

export type DesktopBridge = {
  /** The shell's own version, such as "0.1.3038" (not the web app's). */
  readonly version?: string;
  /** The computer the shell runs on. Absent in a shell built before #6413. */
  readonly platform?: "darwin" | "win32" | "linux";
  /**
   * Open Supabase Auth's sign-in page in the member's default browser.
   * Resolves to whether it opened: the shell refuses any address that isn't a
   * sign-in returning to this app.
   */
  openExternal(url: string): Promise<boolean>;
  /** The unread count on the dock or taskbar icon; 0 clears it. */
  setBadgeCount?(count: number): void;
  /**
   * Whether a channel has new messages that address nobody: the icon's
   * quieter mark, beside the count. Absent in a shell built before #6488.
   */
  setUnreadMessages?(unread: boolean): void;
  /** Bring the window forward, from the tray if it is hidden there. */
  showWindow?(): void;
  /**
   * The shell's last failed update not yet handed over, or `null` (#6595);
   * `lib/desktop/update-problem.ts` checks its shape. Absent in a shell built
   * before #6595.
   */
  takeUpdateProblem?(): Promise<unknown>;
  /**
   * This copy's updating: whether it updates itself, the version downloaded
   * and waiting, and whether its updating keeps failing.
   * `lib/desktop/update-ready.ts` checks its shape. Absent in a shell built
   * before 2026-12-03.
   */
  updateStatus?(): Promise<unknown>;
  /** Install the waiting update now: the app quits, installs and reopens. */
  restartToUpdate?(): void;
  /**
   * Just before a chat photo downloads: when it was taken (ISO), which the
   * shell gives the saved file as its modified time (#7567). Absent in a
   * shell built before #7567.
   */
  datePhotoDownload?(url: string, takenAt: string): void;
};

/** The shell's bridge, or `null` in a browser and on the server. */
export function desktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as { frappDesktop?: Partial<DesktopBridge> }).frappDesktop;
  return typeof bridge?.openExternal === "function" ? (bridge as DesktopBridge) : null;
}

/**
 * Where a provider returns to in the member's browser when the sign-in was
 * started in the desktop app: a route that moves the code off `?code=`
 * (`app/auth/desktop/route.ts`) and sends the browser on to the page that
 * hands it back to the app (`app/(auth)/desktop-sign-in/page.tsx`). The shell
 * only opens a sign-in that returns to the first
 * (`apps/desktop/src/shared/auth-link.ts`).
 */
export const DESKTOP_HANDOFF_PATH = "/auth/desktop";
export const DESKTOP_SIGN_IN_PATH = "/desktop-sign-in";

/**
 * The page's name for the code. Not `code`: the Supabase browser client reads
 * that name from any page's address and tries to exchange it.
 */
export const DESKTOP_CODE_PARAM = "handoff";
/**
 * Which sign-in this is: a random value the web app sets when the member
 * presses the button. The shell takes a returning link only when it carries
 * the value of the sign-in it opened.
 */
export const DESKTOP_FLOW_PARAM = "flow";
export const DESKTOP_AUTH_ERROR_PARAM = "authError";

/**
 * The link scheme each desktop app answers to. There are two apps, as on the
 * phone: Frapp opens production and Frapp Staging opens staging
 * (`apps/desktop/src/shared/variant.ts`, which a test there holds to this
 * table's values). Each claims only its own scheme, so with both installed a
 * staging sign-in can't open the production app.
 */
export const DESKTOP_AUTH_SCHEMES = {
  production: "frapp-desktop",
  staging: "frapp-desktop-staging",
} as const;

const STAGING_WEB_HOST = "app.staging.frapp.live";

/**
 * The scheme of the desktop app that opens this web origin. The sign-in page
 * runs on the origin the app loaded, so the host says which app started it.
 * Anything but the staging host gets the production scheme: that is
 * production itself, and a developer's local web app, which the unpackaged
 * shell opens as the production variant.
 */
export function desktopAuthScheme(hostname: string): string {
  return hostname === STAGING_WEB_HOST
    ? DESKTOP_AUTH_SCHEMES.staging
    : DESKTOP_AUTH_SCHEMES.production;
}

/**
 * The link that opens that desktop app from a browser (#6491), on the chat
 * channel the member is reading when there is one. The shell takes exactly
 * this shape (`apps/desktop/src/shared/open-link.ts`): it can bring the
 * window forward and name a channel, nothing else.
 */
export function desktopOpenLink(hostname: string, channelId?: string | null): string {
  const link = `${desktopAuthScheme(hostname)}://open`;
  return channelId ? `${link}?channel=${encodeURIComponent(channelId)}` : link;
}

/** That app's name, for the page that sends the member back to it. */
export function desktopAppName(hostname: string): string {
  return hostname === STAGING_WEB_HOST ? "Frapp Staging" : "Frapp";
}

/**
 * The link that opens the desktop app to finish a sign-in, or `null` when the
 * page was reached without a code. Only the code, where to land and the flow
 * cross into the app; the shell accepts exactly this shape, on its own scheme.
 */
export function desktopAuthLink(params: URLSearchParams, hostname: string): string | null {
  const code = params.get(DESKTOP_CODE_PARAM);
  if (!code) return null;
  const handedBack = new URLSearchParams({ code });
  for (const name of ["next", DESKTOP_FLOW_PARAM]) {
    const value = params.get(name);
    if (value) handedBack.set(name, value);
  }
  return `${desktopAuthScheme(hostname)}://auth/callback?${handedBack.toString()}`;
}
