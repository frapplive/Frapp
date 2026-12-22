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
 * build is then what every stable phone runs. (An app closed in the seconds
 * the download takes does run that older JavaScript, for one launch.)
 *
 * One move a launch, for the same reason: going back to the channel that is
 * running finds nothing newer than itself, which would leave expo-updates
 * holding only the other channel's update. A ring that changes again waits
 * for the next launch.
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
  /** Move to `ring`, unless this launch already moved. Never rejects. */
  follow(ring: ReleaseRing): Promise<void>;
}

export function createRingFollower(port: RingPort): RingFollower {
  const from = port.channel;
  let moved = false;
  let last = Promise.resolve();

  const move = async (ring: ReleaseRing) => {
    if (moved || (from !== STABLE_CHANNEL && from !== BETA_CHANNEL)) return;
    const to = ring === "beta" ? BETA_CHANNEL : STABLE_CHANNEL;
    if (to === from) return;
    try {
      port.askFor(to);
    } catch (error) {
      port.report(error);
      return;
    }
    try {
      moved = (await port.checkAndFetch()) || to === STABLE_CHANNEL;
    } catch (error) {
      port.report(error);
    }
    if (!moved) port.askFor(from);
  };

  return {
    follow(ring) {
      last = last.then(() => move(ring)).catch(port.report);
      return last;
    },
  };
}
