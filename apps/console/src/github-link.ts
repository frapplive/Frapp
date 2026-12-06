/**
 * Connecting the console to GitHub, and where that stands (#6886).
 *
 * The App's three values live in Secret Manager and can be stored while the
 * console runs, so connecting is something the process keeps trying, not a
 * step of its boot. What changed is when it first tries: before the server
 * listens, for up to `BOOT_WAIT_MS`, so that the front door (Caddy) holds
 * the first requests after a restart until the console can really write,
 * instead of letting them in to be refused as read-only.
 *
 * `state()` is what a write and /healthz are told:
 *   connecting      the values have not been looked for yet, or are being
 *                   loaded; a write is told to send again in a few seconds
 *   connected       the copy and the acts are made
 *   not_configured  no values are stored; the console runs read-only
 *   blocked         something is stored but could not be used (a key Node
 *                   cannot read, Secret Manager refusing); read-only too
 */

export type GithubState = "connecting" | "connected" | "not_configured" | "blocked";

/** How long boot waits for GitHub before it listens anyway. Caddy holds requests longer than this (Caddyfile.template). */
export const BOOT_WAIT_MS = 10_000;

export interface GithubLink<C> {
  state(): GithubState;
  /** What connecting made, once it has. */
  current(): C | null;
  /** Why the stored values could not be used, when they could not. */
  blocked(): string | null;
  /** Tries to connect, if not connected yet. One try at a time: a second call while one runs waits for it. */
  connect(): Promise<void>;
  /** Tries to connect, for up to `ms`. Resolves either way; a try that outlasts it keeps going. */
  connectWithin(ms: number): Promise<void>;
}

export function createGithubLink<F, C>(options: {
  /** Reads the stored values: null when none are stored. */
  load: () => Promise<F | null>;
  /** Makes what the console uses from them. Throws for values that cannot be used. */
  make: (found: F) => C;
  log: (line: string) => void;
}): GithubLink<C> {
  let made: C | null = null;
  let state: GithubState = "connecting";
  let why: string | null = null;
  let trying: Promise<void> | null = null;

  const attempt = async () => {
    try {
      const found = await options.load();
      if (!found) {
        state = "not_configured";
        why = null;
        return;
      }
      made = options.make(found);
      state = "connected";
      why = null;
      options.log(JSON.stringify({ event: "github_app_configured" }));
    } catch (error) {
      // The reasons name a secret and what was wrong with it, never a value.
      why = (error instanceof Error ? error.message : String(error)).slice(0, 300);
      state = "blocked";
      options.log(JSON.stringify({ event: "github_copy_blocked", reason: why }));
    }
  };

  const connect = () => {
    if (made) return Promise.resolve();
    trying ??= attempt().finally(() => {
      trying = null;
    });
    return trying;
  };

  return {
    state: () => state,
    current: () => made,
    blocked: () => why,
    connect,
    async connectWithin(ms) {
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([connect(), new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)))]).finally(() => clearTimeout(timer));
    },
  };
}
