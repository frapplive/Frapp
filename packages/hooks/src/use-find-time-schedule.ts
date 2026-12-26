import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  findTimeSchedule,
  findTimeTakenLine,
  type FindTimeSchedule,
  type FindTimeScheduleLink,
} from "@repo/chat-core/find-time-schedule";
import {
  messageCacheKey,
  type ChannelCache,
  type ChatMessage,
} from "@repo/chat-core/types";
import {
  conversationAttendance,
  type ConversationAudience,
} from "@repo/validation";
import { channelMembersQuery } from "./use-chat";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * A Find a time card's **Make the event** (#7590, #9181), once for web's side
 * pane and the phone's screen: New event filled in from the card and the time
 * pressed (`findTimeSchedule`), handed to `open`.
 *
 * Who it is for is the people in the conversation. Where they have to be named
 * and aren't known yet, the press reads them first, and `failed` says so when
 * it can't: a form that opened without them would invite nobody.
 *
 * The callback never changes: the rows' kit holds it, and must not change
 * with the channel's own row, which every new message rewrites, or every
 * message is drawn again each time.
 */
export function useMakeFindTimeEvent({
  channel,
  readerIds,
  open,
  failed,
}: {
  channel: ConversationAudience & { id: string };
  /** `useConversationReaders`. */
  readerIds: readonly string[] | null;
  open: (schedule: FindTimeSchedule) => void;
  failed: (error: unknown) => void;
}): (message: ChatMessage, optionId: string) => void {
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const read = () =>
    queryClient.fetchQuery(channelMembersQuery(client, chapterId, channel.id));
  const latest = { channel, readerIds, open, failed, read };
  const here = useRef<typeof latest | null>(latest);
  useLayoutEffect(() => {
    here.current = latest;
  });
  // Gone from the conversation, a read still on its way opens nothing.
  useEffect(
    () => () => {
      here.current = null;
    },
    [],
  );
  return useCallback((message: ChatMessage, optionId: string) => {
    const pressed = here.current;
    if (!pressed) return;
    const openFor = (ids: readonly string[] | null) => {
      const attendance = conversationAttendance(pressed.channel, ids);
      const schedule =
        attendance && findTimeSchedule(message, optionId, attendance);
      if (schedule) here.current?.open(schedule);
      return attendance !== null;
    };
    if (openFor(pressed.readerIds)) return;
    pressed.read().then(
      (readers) => {
        if (here.current?.channel.id !== pressed.channel.id) return;
        openFor(readers.map((reader) => reader.user_id));
      },
      (error: unknown) => here.current?.failed(error),
    );
  }, []);
}

/**
 * Why the New event a card opened can't be made any more, or `null`
 * (`findTimeTakenLine`), from the conversation's live copy of the card: the
 * server can make its event while the form is open.
 */
export function useFindTimeTaken({
  channelId,
  messageId,
  threadRootId,
}: FindTimeScheduleLink): string | null {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (onChange: () => void) => queryClient.getQueryCache().subscribe(onChange),
    [queryClient],
  );
  const read = () =>
    findTimeTakenLine(
      queryClient.getQueryData<ChannelCache>(
        messageCacheKey(channelId, threadRootId),
      )?.byId[messageId],
    );
  return useSyncExternalStore(subscribe, read, read);
}
