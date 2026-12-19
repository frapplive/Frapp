import { useState, type ReactNode } from "react";
import { useRouter } from "expo-router";
import {
  DIRECTORY_WORDS as WORDS,
  type Directory,
  type DirectoryRow,
} from "@repo/hooks";
import { useUnblockAsk } from "@repo/hooks/ask-first";
import { directoryRowMenu } from "@repo/hooks/directory-page";
import { dmChannelIdOf } from "@repo/hooks/dm-search";
import { errorCopy } from "@repo/hooks/error-copy";
import { useGetOrCreateDm } from "@repo/hooks/use-chat";
import { useBlockedUserIds } from "@repo/hooks/use-chat-safety";
import {
  blockActionLabel,
  unblockActionLabel,
} from "@repo/chat-core/block-copy";
import {
  messageRowState,
  otherRealMemberId,
  startDmFailedTitle,
} from "@repo/chat-core/message-member";
import { AskFirst, BlockDialog } from "../chat/moderation-sheets";
import { channelPath } from "../shell/places";
import type { MenuEntry } from "../ui/menu";
import { toast, toastLine } from "../ui/toast";
import { MemberRolesSheet } from "./member-roles-sheet";

/**
 * A Directory row's long press (#7898 row 7), web's row right-click
 * (`member-rows.tsx`): Message, Roles (the member page's toggle list), then
 * after a line Block or Unblock, each only where it applies
 * (`directoryRowMenu`). `menuFor` gives a row its entries; `node` draws the
 * sheet and the dialogs they open, once for the whole list.
 */
export function useDirectoryRowActions(dir: Directory): {
  menuFor: (row: DirectoryRow) => MenuEntry[];
  node: ReactNode;
} {
  const router = useRouter();
  const blockList = useBlockedUserIds();
  const dm = useGetOrCreateDm({ awaitRefetch: false });
  const [roles, setRoles] = useState<DirectoryRow | null>(null);
  const [blocking, setBlocking] = useState<DirectoryRow | null>(null);
  const [unblocking, setUnblocking] = useState<DirectoryRow | null>(null);
  const unblock = useUnblockAsk(
    unblocking
      ? { userId: unblocking.member.user_id, name: unblocking.name }
      : null,
  );

  const message = (row: DirectoryRow) =>
    dm.mutate(
      { member_id: row.member.user_id },
      {
        onSuccess: (data) => {
          const channelId = dmChannelIdOf(data);
          if (channelId) router.push(channelPath(channelId));
          else
            toast({
              line: startDmFailedTitle(row.name),
              track: "row-actions: start dm failed title",
            });
        },
        onError: (error) =>
          toast({
            line: toastLine(startDmFailedTitle(row.name), errorCopy(error)),
            track: "row-actions: toast line",
          }),
      },
    );

  const menuFor = (row: DirectoryRow): MenuEntry[] => {
    const userId = row.member.user_id;
    const self = userId === dir.viewerId;
    const actions = directoryRowMenu({
      self,
      canMessage:
        messageRowState({
          memberId: otherRealMemberId(userId, dir.viewerId),
          blockList,
        }).kind === "ready",
      // A cheap check per row; the Roles list itself applies the rank rules
      // and locks what the viewer can't change, as web's row menu does.
      canSetRoles: dir.can.giveRole && dir.givableRoles.length > 0,
      blocked: blockList.ids.has(userId),
    });
    return actions.map((action): MenuEntry => {
      switch (action) {
        case "separator":
          return "separator";
        case "message":
          return {
            label: WORDS.message,
            icon: "message",
            onSelect: () => message(row),
          };
        case "roles":
          return {
            label: WORDS.roles,
            icon: "roles",
            onSelect: () => setRoles(row),
          };
        case "block":
          return {
            label: blockActionLabel(row.name || null),
            track: "row-actions: block action label",
            icon: "block",
            danger: true,
            onSelect: () => setBlocking(row),
          };
        case "unblock":
          return {
            label: unblockActionLabel(row.name || null),
            track: "row-actions: unblock action label",
            icon: "block",
            onSelect: () => setUnblocking(row),
          };
      }
    });
  };

  // The row as last read, so the list shows what a tick saved.
  const rolesOf = roles ? (dir.rowFor(roles.member.user_id) ?? roles) : null;
  const node = (
    <>
      <MemberRolesSheet
        open={roles !== null}
        onClose={() => setRoles(null)}
        memberId={rolesOf?.member.id ?? null}
        userId={rolesOf?.member.user_id ?? ""}
        name={rolesOf?.name ?? ""}
        dir={dir}
        held={rolesOf?.member.role_ids ?? []}
      />
      <BlockDialog
        target={
          blocking
            ? {
                userId: blocking.member.user_id,
                name: blocking.name,
                inDirectory: true,
              }
            : null
        }
        onClose={() => setBlocking(null)}
      />
      <AskFirst
        open={unblocking !== null}
        onClose={() => setUnblocking(null)}
        {...unblock}
      />
    </>
  );
  return { menuFor, node };
}
