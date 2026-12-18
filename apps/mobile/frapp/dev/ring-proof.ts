/**
 * The ring proof (#7638, for #7339): can the one installed app switch to a
 * second update channel at runtime, run that channel's bundle, keep it across
 * a cold start, and switch back? A temporary test screen for one tester,
 * deleted once the proof's evidence is posted (unless #7339 keeps it as the
 * seed of the real ring switch).
 *
 * Who sees it: only the signed-in account whose id is
 * `EXPO_PUBLIC_RING_PROOF_USER_ID`, and only in Frapp Staging (the binary
 * whose application id is `live.frapp.mobile.staging`, the staging profile's,
 * so not a `preview` build, whose channel isn't `staging`). That variable
 * lives in the EAS `preview` environment alone, which the production channel
 * never pulls, so a production bundle has no id and the row is drawn for
 * nobody. Every other staging member runs the same code and never sees it.
 *
 * The switch is `Updates.setUpdateRequestHeadersOverride`, the one that needs
 * no `disableAntiBrickingMeasures` (never `setUpdateURLAndRequestHeadersOverride`):
 * it only works when the binary embeds the `expo-channel-name` header, which
 * an EAS build of a profile with a `channel` does.
 */

import * as Application from "expo-application";
import { useCurrentUser } from "@repo/hooks";
import { ownProfileOf } from "@repo/hooks/own-profile";

/** The ring channel the proof switches to, and the binary's own channel it returns to. */
export const RING_PROOF_CHANNEL = "staging-beta";
export const RING_PROOF_BASE_CHANNEL = "staging";

/** Frapp Staging's application id, the staging profile's (`apps/mobile/app.config.js`). */
export const STAGING_APPLICATION_ID = "live.frapp.mobile.staging";

/** The header expo-updates sends to pick a channel. */
const CHANNEL_HEADER = "expo-channel-name";

export function ringProofAllowed({
  userId,
  proofUserId,
  applicationId,
}: {
  userId: string | null | undefined;
  proofUserId: string | null | undefined;
  applicationId: string | null | undefined;
}): boolean {
  const want = (proofUserId ?? "").trim();
  return (
    applicationId === STAGING_APPLICATION_ID &&
    want.length > 0 &&
    userId === want
  );
}

/**
 * Whether this account, in this bundle, may see the ring proof. Here rather
 * than beside the screen so Profile's menu asks without loading expo-updates.
 */
export function useRingProofAllowed(): boolean {
  const me = useCurrentUser();
  return ringProofAllowed({
    userId: ownProfileOf(me.data)?.id,
    proofUserId: process.env.EXPO_PUBLIC_RING_PROOF_USER_ID,
    applicationId: Application.applicationId,
  });
}

/**
 * Whether this account may open the preview's test screens (the gallery, the
 * glass test, the ring switch test): a build for development, or the ring
 * proof's tester (#7638), and never any other member (#8191). Null while the
 * account is still loading, so a deep link isn't turned away before it is
 * known.
 */
export function useTestScreensAllowed(): boolean | null {
  const me = useCurrentUser();
  const ringProof = useRingProofAllowed();
  if (__DEV__ || ringProof) return true;
  return me.data === undefined && me.isPending ? null : false;
}

/** What this launch runs, as the screen lists it and the evidence table records it. */
export type RingProofFacts = {
  channel: string | null;
  updateId: string | null;
  runtimeVersion: string | null;
  isEmbeddedLaunch: boolean;
  createdAt: Date | null;
  /** `EXPO_PUBLIC_FRAPP_RING` as this bundle was published with it: `beta` on the ring. */
  ring: string | null;
};

export function ringProofLines(facts: RingProofFacts): [string, string][] {
  return [
    ["Ring", facts.ring || "none"],
    ["Channel", facts.channel || "none"],
    ["Update id", facts.updateId || "none"],
    ["Launched from", facts.isEmbeddedLaunch ? "store build" : "update"],
    ["Published", facts.createdAt ? facts.createdAt.toISOString() : "n/a"],
    ["Runtime", facts.runtimeVersion || "none"],
  ];
}

/** The lines as one block of text, to paste into the issue. */
export function ringProofText(facts: RingProofFacts): string {
  return ringProofLines(facts)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}

/** The parts of expo-updates the switch uses, handed in so it is tested without a phone. */
export type RingProofUpdates = {
  setUpdateRequestHeadersOverride: (
    headers: Record<string, string> | null,
  ) => void;
  fetchUpdateAsync: () => Promise<{ isNew: boolean }>;
  reloadAsync: () => Promise<void>;
};

/**
 * Point this app at `channel` (`null`: back to the binary's own), fetch that
 * channel's newest update, and restart into it. Resolves with a line to show
 * only when it doesn't restart; any error is thrown as expo-updates gave it,
 * for the screen to show word for word.
 */
export async function switchRingChannel(
  channel: string | null,
  updates: RingProofUpdates,
): Promise<string> {
  updates.setUpdateRequestHeadersOverride(
    channel ? { [CHANNEL_HEADER]: channel } : null,
  );
  const fetched = await updates.fetchUpdateAsync();
  // Restart even when nothing new was fetched: the override changes which
  // stored update the launcher may pick, and the restart is what shows it.
  await updates.reloadAsync();
  return fetched.isNew
    ? "Restarting into the fetched update."
    : "Nothing new on that channel; restarted anyway.";
}
