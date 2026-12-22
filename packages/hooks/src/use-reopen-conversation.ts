import { dmChannelIdOf } from "./dm-search";
import { otherMemberId } from "./hide-conversation";
import { useGetOrCreateDm } from "./use-chat";

/**
 * Opening a conversation the member hid, from the Hidden fold at the end of
 * Messages, on the web and the phone: reopening it with the other person
 * (`POST /v1/channels/dm`) is what brings it back to the list
 * (`spec/behavior/chat/README.md` § Direct Messages). `onOpen` gets the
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
  return (channel) => {
    const other = otherMemberId(channel, viewerId);
    if (!other || isPending) return;
    void mutateAsync({ member_id: other }).then(
      (dm) => onOpen(dmChannelIdOf(dm) ?? channel.id),
      onFailed,
    );
  };
}
