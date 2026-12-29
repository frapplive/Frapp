import { dmChannelIdOf } from "./dm-search";
import { otherMemberId } from "./hide-conversation";
import { isOutsideRow } from "./shared-conversations";
import { useGetOrCreateDm } from "./use-chat";
import { useStartDirect } from "./other-chapters";

/**
 * Opening a conversation the member hid, from the Hidden fold at the end of
 * Messages, on the web and the phone: reopening it with the other person
 * (`POST /v1/channels/dm`) is what brings it back to the list
 * (`spec/behavior/chat/README.md` § Direct Messages). One with someone at
 * another chapter is started again with them there. `onOpen` gets the
 * conversation to open, `onFailed` is how the app says it couldn't. A press
 * while one is reopening does nothing.
 */
export function useReopenConversation(
  viewerId: string | null,
  {
    onOpen,
    onFailed,
  }: {
    onOpen: (channelId: string) => void;
    onFailed: (error: unknown) => void;
  },
): (channel: { id: string; member_ids?: readonly string[] | null }) => void {
  // The list already observes the channels, so it is answered as soon as
  // the conversation exists (`GetOrCreateDmOptions`).
  const { mutateAsync, isPending } = useGetOrCreateDm({ awaitRefetch: false });
  const startDirect = useStartDirect();
  return (channel) => {
    if (isOutsideRow(channel)) {
      if (startDirect.isPending) return;
      const { person, chapter } = channel;
      // With them or their chapter deleted there is nobody to start it with.
      if (!person.user_id || !chapter.id) return onOpen(channel.id);
      void startDirect
        .mutateAsync({ user_id: person.user_id, chapter_id: chapter.id })
        .then(({ id }) => onOpen(id), onFailed);
      return;
    }
    const other = otherMemberId(channel, viewerId);
    if (!other || isPending) return;
    void mutateAsync({ member_id: other }).then(
      (dm) => onOpen(dmChannelIdOf(dm) ?? channel.id),
      onFailed,
    );
  };
}
