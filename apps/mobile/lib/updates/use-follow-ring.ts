import { useEffect, useRef } from "react";
import * as Sentry from "@sentry/react-native";
import { onlineManager } from "@tanstack/react-query";
import * as Updates from "expo-updates";
import { useMyReleaseRing } from "@repo/hooks";
import { useAuthSession } from "@/lib/auth-session";
import {
  createRingFollower,
  STABLE_CHANNEL,
  type RingFollower,
} from "./follow-ring";
import { checkAndFetchUpdate, updatesEnabled } from "./reload";

function startFollower(): RingFollower {
  return createRingFollower({
    channel: Updates.channel,
    askFor: (channel) =>
      Updates.setUpdateRequestHeadersOverride(
        // Null is the store build's own channel.
        channel === STABLE_CHANNEL ? null : { "expo-channel-name": channel },
      ),
    checkAndFetch: checkAndFetchUpdate,
    report(error) {
      if (!onlineManager.isOnline()) return;
      Sentry.captureException(error, {
        level: "warning",
        fingerprint: ["expo-updates", "ring"],
        tags: { "expo.updates.step": "ring" },
      });
    },
  });
}

/**
 * Keeps this phone on its member's release ring (`follow-ring.ts` has the
 * rule). Mounted once, in `AppRuntime`. A ring that can't be read, or no one
 * signed in, changes nothing.
 */
export function useFollowRing(): void {
  const { status } = useAuthSession();
  const { data: ring } = useMyReleaseRing({
    enabled: status === "authenticated",
  });
  const follower = useRef<RingFollower | null>(null);
  useEffect(() => {
    if (!ring || !updatesEnabled()) return;
    follower.current ??= startFollower();
    void follower.current.follow(ring);
  }, [ring]);
}
