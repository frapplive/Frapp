import { useEffect, useRef, useState } from "react";
import { useIsFocused } from "expo-router";
import {
  landingChannelId,
  lastChannelLandingId,
  useActiveChapterId,
  useChannels,
  useViewerUserId,
  type LandingChannel,
} from "@repo/hooks";
import {
  chatLaunchWindowLeftMs,
  claimLaunchJump,
  launchedFromSignIn,
  launchJumpOpen,
  readLastChannel,
} from "@/lib/chat/last-channel";

/**
 * The launch jump: launch opens the last channel the member was in, then
 * back goes to the list, the way Discord does (owner, 2026-11-05;
 * `spec/ui/mobile/navigation.md` § Launch). The Chat tab makes it here once
 * the channel list has answered (#7153).
 *
 * The rule for which channel counts is `lastChannelLandingId`, the one web
 * reads too, so a channel hidden, deleted or no longer visible since is not
 * opened. The channel is the one an open conversation kept in the
 * per-device memory (`lib/chat/last-channel.ts`). Someone who has just signed
 * in may have none here, and lands where the chapter does (`landingChannelId`).
 *
 * Once per launch: a list that answers after the tab has
 * lost focus spends the jump, and a read that answers after it opens
 * nothing, so the member is never pulled out of where they moved on to.
 *
 * Returns whether the tab should hold its list behind the skeleton: true
 * while the jump may still happen, so the list never flashes before the
 * channel lands over it (owner, 2026-11-07).
 */
export function useLaunchChannel(open: (channelId: string) => void): boolean {
  const viewerId = useViewerUserId();
  const chapterId = useActiveChapterId();
  const channels = useChannels();
  const focused = useIsFocused();
  const inFront = useRef(false);
  useEffect(() => {
    inFront.current = focused;
    return () => {
      inFront.current = false;
    };
  }, [focused]);
  const listAnswered = channels.isSuccess;
  const [holding, setHolding] = useState(() => launchJumpOpen());
  useEffect(() => {
    if (!holding) return;
    if (channels.isError || !focused) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- release the launch hold on an external edge (a failed list read, the tab losing focus)
      setHolding(false);
    }
    // Past the launch window the jump can no longer happen.
    const timer = setTimeout(() => setHolding(false), chatLaunchWindowLeftMs());
    return () => clearTimeout(timer);
  }, [holding, channels.isError, focused]);
  // Read when the read answers, never captured at the claim, so a list that
  // changed while storage was read decides.
  const listRef = useRef<readonly LandingChannel[]>([]);
  const openRef = useRef(open);
  useEffect(() => {
    listRef.current = Array.isArray(channels.data)
      ? (channels.data as LandingChannel[])
      : [];
    openRef.current = open;
  }, [channels.data, open]);
  useEffect(() => {
    if (!listAnswered || !viewerId) return;
    // Spent either way; no cancellation on cleanup: a re-run must not lose
    // the jump for good.
    if (!claimLaunchJump() || !focused) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the claim is a one-shot module flag outside React; nothing to hold for once it is spent
      setHolding(false);
      return;
    }
    void readLastChannel(viewerId, chapterId).then((stored) => {
      const target = (
        launchedFromSignIn() ? landingChannelId : lastChannelLandingId
      )(listRef.current, stored);
      // The channel takes the focus as it covers the list, which is what lets
      // the list show (above): let go here, and what is over the channels
      // pushes them down in front of the member first.
      if (target && inFront.current) openRef.current(target);
      else setHolding(false);
    });
    // Launch-only: the claim makes later runs no-ops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listAnswered, viewerId]);
  return holding;
}
