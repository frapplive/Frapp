import { useEffect, useRef } from "react";
import { useIsFocused } from "expo-router";
import {
  lastChannelLandingId,
  useActiveChapterId,
  useChannels,
  useViewerUserId,
  type LandingChannel,
} from "@repo/hooks";
import { claimNewFrappLaunch, readLastChannel } from "@/lib/chat/last-channel";

/**
 * The new Frapp's half of the launch jump: launch opens the last channel
 * the member was in, then back goes to the list, the way Discord does
 * (owner, 2026-11-05; `spec/ui/mobile/navigation.md` § Launch). A launch
 * that moves into the new Frapp hands the jump to its Chat tab
 * (`takeChatLaunch`), which makes it here once the channel list has
 * answered (#7153).
 *
 * The rule for which channel counts is `lastChannelLandingId`, the one chat
 * home and web read, so a channel hidden, deleted or no longer visible since
 * is not opened. The channel is the one either Frapp kept: both write the
 * same per-device memory (`lib/chat/last-channel.ts`).
 *
 * Once per launch, like chat home's: a list that answers after the tab has
 * lost focus spends the jump, and a read that answers after it opens
 * nothing, so the member is never pulled out of where they moved on to.
 */
export function useNewFrappLaunchChannel(open: (channelId: string) => void) {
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
    // Spent either way; no cancellation on cleanup, for chat home's reason
    // (a re-run must not lose the jump for good).
    if (!claimNewFrappLaunch() || !focused) return;
    void readLastChannel(viewerId, chapterId).then((stored) => {
      const target = lastChannelLandingId(listRef.current, stored);
      if (target && inFront.current) openRef.current(target);
    });
    // Launch-only: the claim makes later runs no-ops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listAnswered, viewerId]);
}
