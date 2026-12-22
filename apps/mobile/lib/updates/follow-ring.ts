import type { ReleaseRing } from "@repo/hooks";

/**
 * Moves the installed app to its member's release ring
 * (`spec/behavior/release-rings.md` § On the phone).
 *
 * A ring is an update channel. The store app is built on `production`, which
 * is stable, and asks for `beta`'s updates once it is told to; expo-updates
 * keeps the choice across launches and runs only updates that came from the
 * channel it asks for. So a move is: ask for the other channel, download what
 * it holds, and let the ordinary rules run it (`resume-updates.ts`, Restart
 * to update). Nothing restarts the app here.
 *
 * Until something from the new channel is on the phone, the next cold launch
 * would find none of its updates and fall back to the JavaScript inside the
 * store build, which can be weeks old. So a move to beta that downloads
 * nothing is undone. A move to stable that finds nothing stands: the store
 * build is then what every stable phone runs.
 *
 * Pure apart from the port, so it is tested without a phone.
 */

/** The channel the store build was made for (`apps/mobile/eas.json`). */
export const STABLE_CHANNEL = "production";
/** `scripts/eas-update.mjs` RING_CHANNELS names it too. */
export const BETA_CHANNEL = "beta";

export interface RingPort {
  /** The channel this launch runs. Any but the two rings' is never moved. */
  readonly channel: string | null;
  /** Ask for this channel's updates from now on. */
  askFor(channel: string): void;
  /** Look for an update and download it. True when there was one. */
  checkAndFetch(): Promise<boolean>;
  report(error: unknown): void;
}

export interface RingFollower {
  /** Move to `ring`, after any move still running. Never rejects. */
  follow(ring: ReleaseRing): Promise<void>;
}

export function createRingFollower(port: RingPort): RingFollower {
  let asking = port.channel;
  let last = Promise.resolve();

  const move = async (ring: ReleaseRing) => {
    const from = asking;
    if (from !== STABLE_CHANNEL && from !== BETA_CHANNEL) return;
    const to = ring === "beta" ? BETA_CHANNEL : STABLE_CHANNEL;
    if (to === from) return;
    try {
      port.askFor(to);
      asking = to;
      if ((await port.checkAndFetch()) || to === STABLE_CHANNEL) return;
    } catch (error) {
      port.report(error);
      if (asking === from) return;
    }
    port.askFor(from);
    asking = from;
  };

  return {
    follow(ring) {
      last = last.then(() => move(ring)).catch(port.report);
      return last;
    },
  };
}
