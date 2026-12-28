import { useRouter } from "expo-router";
import {
  messageRowState,
  otherRealMemberId,
  startDmFailedTitle,
} from "@repo/chat-core/message-member";
import { dmChannelIdOf } from "@repo/hooks/dm-search";
import { failureLine } from "@repo/hooks/error-copy";
import { useGetOrCreateDm } from "@repo/hooks/use-chat";
import { useBlockedUserIds } from "@repo/hooks/use-chat-safety";
import { channelPath } from "../shell/places";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * Message, on a row that names a member: the Directory's, and study hours'
 * (#8758). `canMessage` is false for yourself and for someone either of you
 * blocked, so those rows leave it out.
 */
export function useMessageMember(viewerId: string | null | undefined) {
  const router = useRouter();
  const blockList = useBlockedUserIds();
  const dm = useGetOrCreateDm({ awaitRefetch: false });
  return {
    blockList,
    canMessage: (userId: string) =>
      messageRowState({
        memberId: otherRealMemberId(userId, viewerId ?? null),
        blockList,
      }).kind === "ready",
    message: ({ userId, name }: { userId: string; name: string }) =>
      dm.mutate(
        { member_id: userId },
        {
          onSuccess: (data) => {
            const channelId = dmChannelIdOf(data);
            if (channelId) router.push(channelPath(channelId));
            else
              errorToast({
                line: startDmFailedTitle(name),
                track: "message-member: start dm failed title",
              });
          },
          onError: (error) =>
            errorToast({
              line: failureLine(error, startDmFailedTitle(name)),
              track: "message-member: toast line",
            }),
        },
      ),
  };
}
