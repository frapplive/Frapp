/**
 * Chat timeouts and mutes on a phone chat screen (#6006, #6334,
 * `spec/behavior/chat/README.md` § Timeouts, § Mutes): the composer's hint
 * while the viewer is timed out of the open channel or muted in it, whether
 * a message's long-press offers Time out and Mute in #channel here, and the
 * sheets they open. The channel screen and a message thread both read it, so the two
 * can't drift; the words are `@repo/chat-core/chat-timeout`'s and
 * `chat-mute`'s, which web reads too.
 */
import { useCallback, useRef, useState } from "react";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  chatTimeoutNotice,
  canTimeOutSender,
  timeOutOfferedIn,
} from "@repo/chat-core/chat-timeout";
import {
  canMuteSender,
  chatMuteNotice,
  muteOfferedIn,
} from "@repo/chat-core/chat-mute";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMyChatTimeout, useNowDate, usePermissionList } from "@repo/hooks";
import { can } from "@repo/validation";
import {
  TimeoutMemberSheet,
  type TimeoutSheetTarget,
} from "@/components/chat/timeout-member-sheet";
import {
  MuteMemberSheet,
  type MuteSheetTarget,
} from "@/components/chat/mute-member-sheet";

export function useChatTimeoutHere(
  channel:
    | { id?: string | null; name?: string | null; type?: string | null }
    | null
    | undefined,
) {
  const myTimeout = useMyChatTimeout();
  const now = useNowDate();
  // A timeout's first: it reaches every channel, and says until when.
  const notice =
    chatTimeoutNotice(myTimeout.data, channel, now) ??
    chatMuteNotice(myTimeout.data?.mutes, channel);
  const permissions = usePermissionList();
  const offered = timeOutOfferedIn(
    can("members:timeout", permissions),
    channel,
  );
  const muteOffered = muteOfferedIn(can("members:mute", permissions), channel);
  const channelId = channel?.id ?? null;
  const channelName = channel?.name ?? "";

  const muteSheetRef = useRef<BottomSheetModal>(null);
  const [muteTarget, setMuteTarget] = useState<MuteSheetTarget | null>(null);
  const openMute = useCallback((next: MuteSheetTarget) => {
    setMuteTarget(next);
    muteSheetRef.current?.present();
  }, []);

  /** The long-press's Mute target for a message, or `null` where none is offered. */
  const muteTargetFor = useCallback(
    (
      message: Pick<ChatMessage, "sender_id" | "_status" | "is_deleted"> &
        Partial<Pick<ChatMessage, "kind" | "payload">>,
      viewerId: string | null,
      name: string | null,
    ): MuteSheetTarget | null =>
      message.sender_id &&
      channelId &&
      canMuteSender(message, viewerId, muteOffered)
        ? {
            userId: message.sender_id,
            name: name ?? "this member",
            channel: { id: channelId, name: channelName },
          }
        : null,
    [muteOffered, channelId, channelName],
  );

  const sheetRef = useRef<BottomSheetModal>(null);
  const [target, setTarget] = useState<TimeoutSheetTarget | null>(null);
  const open = useCallback((next: TimeoutSheetTarget) => {
    setTarget(next);
    sheetRef.current?.present();
  }, []);

  /** The long-press row's target for a message, or `null` where none is offered. */
  const targetFor = useCallback(
    (
      message: Pick<ChatMessage, "sender_id" | "_status" | "is_deleted"> &
        Partial<Pick<ChatMessage, "kind" | "payload">>,
      viewerId: string | null,
      name: string | null,
    ): TimeoutSheetTarget | null =>
      message.sender_id && canTimeOutSender(message, viewerId, offered)
        ? { userId: message.sender_id, name: name ?? "this member" }
        : null,
    [offered],
  );

  return {
    /** The composer's hint while timed out here, or `null`. */
    hint: notice
      ? notice.detail
        ? `${notice.title} · ${notice.detail}`
        : notice.title
      : null,
    targetFor,
    open,
    muteTargetFor,
    openMute,
    sheet: (
      <>
        <TimeoutMemberSheet ref={sheetRef} target={target} />
        <MuteMemberSheet ref={muteSheetRef} target={muteTarget} />
      </>
    ),
  };
}
