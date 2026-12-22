"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  DIRECTORY_WORDS as WORDS,
  directoryRowMenu,
  type Directory,
  type DirectoryRow,
  type DirectoryRowAction,
} from "@repo/hooks";
import {
  messageRowState,
  otherRealMemberId,
  startDmFailedTitle,
} from "@repo/chat-core/message-member";
import {
  blockActionLabel,
  unblockActionLabel,
} from "@repo/chat-core/block-copy";
import { useUnblockAsk } from "@repo/hooks/ask-first";
import { dmChannelIdOf } from "@repo/hooks/dm-search";
import { failureLine } from "@repo/hooks/error-copy";
import { useGetOrCreateDm } from "@repo/hooks/use-chat";
import { useBlockedUserIds } from "@repo/hooks/use-chat-safety";
import { AskFirst, BlockDialog } from "../chat/moderation-dialogs";
import { chatAddress } from "../shell/open-channel";
import type { MenuEntry } from "../ui/menu";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { MemberRolesDialog } from "./member-roles";

type Asked = {
  action: Exclude<DirectoryRowAction, "message">;
  row: DirectoryRow;
};

/**
 * A Directory row's right-click menu (#7898 row 7; `directoryRowMenu`, the
 * phone's long-press holds the same): Message, Roles for an officer who may
 * set one of theirs, then after a line Block or Unblock. Each opens what the
 * member's page opens: the direct conversation, the Roles list, and the
 * Block and Unblock questions. The menu is a shortcut; the member's page
 * stays the visible way in to each.
 *
 * The questions are drawn once for the page (`dialogs`), outside every row,
 * so nothing opened from a menu sits inside a row's right-click.
 */
export function useDirectoryRowMenu(dir: Directory) {
  const router = useRouter();
  const blockList = useBlockedUserIds();
  const dm = useGetOrCreateDm({ awaitRefetch: false });
  const [asked, setAsked] = useState<Asked | null>(null);
  const close = () => setAsked(null);
  const target = asked
    ? { userId: asked.row.member.user_id, name: asked.row.name }
    : null;

  const message = (row: DirectoryRow) =>
    dm.mutate(
      { member_id: row.member.user_id },
      {
        onSuccess: (data) => {
          const channelId = dmChannelIdOf(data);
          if (channelId) router.push(chatAddress(channelId, "direct"));
          else
            errorToast({
              line: startDmFailedTitle(row.name),
              track: "row-menu: start dm failed title",
            });
        },
        onError: (error) =>
          errorToast({
            line: failureLine(error, startDmFailedTitle(row.name)),
            track: "row-menu: start dm failed title",
          }),
      },
    );

  const canMessage = (userId: string) =>
    messageRowState({
      memberId: otherRealMemberId(userId, dir.viewerId),
      blockList,
    }).kind === "ready";

  /** A row's Message, the button a wide row shows when pointed at, where one can be sent. */
  const messageOf = (row: DirectoryRow): (() => void) | null =>
    canMessage(row.member.user_id) ? () => message(row) : null;

  const entriesOf = (row: DirectoryRow): MenuEntry[] => {
    const userId = row.member.user_id;
    const actions = directoryRowMenu({
      self: userId === dir.viewerId,
      canMessage: canMessage(userId),
      // A cheap check per row; the Roles list itself applies the rank rules
      // and locks what the viewer can't change.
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
            icon: <S.message />,
            onSelect: () => message(row),
          };
        case "roles":
          return {
            label: WORDS.roles,
            icon: <S.roles />,
            onSelect: () => setAsked({ action, row }),
          };
        case "block":
          return {
            label: blockActionLabel(row.name || null),
            track: "row-menu: block action label",
            icon: <S.block />,
            danger: true,
            onSelect: () => setAsked({ action, row }),
          };
        case "unblock":
          return {
            label: unblockActionLabel(row.name || null),
            track: "row-menu: unblock action label",
            icon: <S.block />,
            onSelect: () => setAsked({ action, row }),
          };
      }
    });
  };

  // The member as the list reads them now, not as the row was when the menu
  // opened, so a change that lands meanwhile shows.
  const roleRow =
    asked?.action === "roles"
      ? (dir.rowFor(asked.row.member.user_id) ?? asked.row)
      : null;
  const dialogs: ReactNode = (
    <>
      {roleRow ? (
        <MemberRolesDialog
          open
          onOpenChange={(open) => (open ? undefined : close())}
          memberId={roleRow.member.id}
          userId={roleRow.member.user_id}
          name={roleRow.name}
          dir={dir}
          held={roleRow.member.role_ids ?? []}
        />
      ) : null}
      {asked?.action === "block" && target ? (
        <BlockDialog
          target={{ ...target, inDirectory: true }}
          onClose={close}
          onNotAMember={close}
        />
      ) : null}
      {asked?.action === "unblock" && target ? (
        <UnblockAsk target={target} onClose={close} />
      ) : null}
    </>
  );

  return { entriesOf, messageOf, dialogs };
}

/** Unblock, asked first in today's words (`useUnblockAsk`), as the member's page asks. */
function UnblockAsk({
  target,
  onClose,
}: {
  target: { userId: string; name: string };
  onClose: () => void;
}) {
  const unblock = useUnblockAsk(target);
  return <AskFirst open onClose={onClose} {...unblock} />;
}
