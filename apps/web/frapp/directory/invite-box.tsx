"use client";

import { useCurrentChapter, usePermissionList } from "@repo/hooks";
import { can } from "@repo/validation";
import { closeBox } from "../shell/box";
import { InviteDialog } from "./invite-dialog";

/** Invite, over whatever page it was asked for on, for someone who can. */
export function InviteBox({ box }: { box: object | null }) {
  const chapter = useCurrentChapter();
  const mayInvite = can("members:invite", usePermissionList());
  return mayInvite ? (
    <InviteDialog
      open={box !== null}
      onOpenChange={(open) => {
        if (!open) closeBox();
      }}
      chapterName={chapter.data?.name ?? null}
    />
  ) : null;
}
