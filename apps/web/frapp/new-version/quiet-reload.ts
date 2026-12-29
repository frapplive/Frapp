import { timing } from "@repo/theme/tokens";

/**
 * Loads a new version of the app while nobody is using it (Paul,
 * 2026-12-29: "can we load the new version when the user is inactive?").
 *
 * An open page keeps the build it started with. Its first move to another
 * page after a deploy asks the web server, which answers with the new build,
 * and Next then loads the whole app again in front of the member. So the app
 * looks for a new build once its member is away and reloads itself then. The
 * phone does the same with its updates (`apps/mobile/lib/updates/`).
 *
 * Never while something would be lost (`busy`), and at most once for each
 * new build, so a page that keeps being given the old one doesn't go round.
 *
 * Pure apart from what it is given, so the rule is tested without a browser.
 */

export interface QuietReloadDeps {
  /** The build this page is. */
  running: string;
  /** The build the server would give it now, or `null` when it can't say. */
  served: () => Promise<string | null>;
  /** The build this tab last reloaded for. */
  triedFor: () => string | null;
  /** Whether a reload would lose something or cut something off. */
  busy: () => boolean;
  now: () => number;
  /** `awayMs` is how long the member has been away. */
  reload: (version: string, awayMs: number) => void;
}

export interface QuietReload {
  /** The page was hidden or came back. */
  seen: (visible: boolean) => void;
  /** The member pressed, typed, scrolled or moved the pointer. */
  touched: () => void;
  tick: () => Promise<void>;
}

export function createQuietReload(deps: QuietReloadDeps): QuietReload {
  let hiddenAt: number | null = null;
  let touchedAt = deps.now();
  let lookedAt: number | null = null;
  let looking = false;
  let gone = false;

  /** How long they have been away, or `null` while they are here. */
  const awayMs = (): number | null => {
    const now = deps.now();
    if (hiddenAt !== null && now - hiddenAt >= timing.awayHidden)
      return now - hiddenAt;
    return now - touchedAt >= timing.awayStill ? now - touchedAt : null;
  };

  return {
    seen(visible) {
      if (visible) {
        hiddenAt = null;
        touchedAt = deps.now();
      } else {
        hiddenAt ??= deps.now();
      }
    },
    touched() {
      touchedAt = deps.now();
    },
    async tick() {
      if (gone || looking || awayMs() === null || deps.busy()) return;
      const now = deps.now();
      if (lookedAt !== null && now - lookedAt < timing.newVersionLook) return;
      lookedAt = now;
      looking = true;
      // Always asked right before a reload, so one never starts with no
      // network, or for a version that was taken back.
      const served = await deps.served();
      looking = false;
      if (served === null || served === deps.running) return;
      if (served === deps.triedFor()) return;
      // Asked again: the look took a moment, and they may be back.
      const away = awayMs();
      if (away === null || deps.busy()) {
        lookedAt = null;
        return;
      }
      gone = true;
      deps.reload(served, away);
    },
  };
}
