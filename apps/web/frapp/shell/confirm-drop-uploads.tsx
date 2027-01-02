"use client";

import { useCallback, useRef, useState } from "react";
import { BACKWORK_UPLOAD_WORDS as W } from "@repo/hooks/backwork-upload";
import type { DropAction } from "@repo/hooks/drop-notice";
import { pickedDropNotice } from "@repo/hooks/picked-files";
import { CONTROL_WORDS } from "@repo/validation";
import { backworkDropNotice } from "@/lib/backwork-upload/session";
import { sendingDropNotice } from "@/lib/chat/sending-files";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";

/** All that `action` would drop, for its confirm dialog; null when nothing. */
export function uploadsDropNotice(action: DropAction): string | null {
  const lines = [
    backworkDropNotice(action),
    sendingDropNotice(action),
    pickedDropNotice(action),
  ];
  return lines.filter((line) => line !== null).join(" ") || null;
}

/**
 * Asks before a chapter switch or a sign-out drops files that aren't uploaded
 * yet: a Backwork upload's (`spec/behavior/backwork.md` § Sorting an upload),
 * those of a message already sent (#9543), and those picked in Upload, Import
 * a folder and Add photos. Each ends itself when the chapter or the account
 * moves (`lib/backwork-upload/session.ts`, `lib/chat/staged-files.ts`,
 * `@repo/hooks/picked-files`), and counts on whoever moved it having asked.
 * `confirmDrop` resolves true when nothing would be lost or the member agrees;
 * render `dialog` beside the control.
 */
export function useConfirmDropUploads() {
  const [asking, setAsking] = useState<{
    action: DropAction;
    line: string;
  } | null>(null);
  const answer = useRef<((agreed: boolean) => void) | null>(null);

  const confirmDrop = useCallback((action: DropAction): Promise<boolean> => {
    const line = uploadsDropNotice(action);
    if (!line) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
      setAsking({ action, line });
    });
  }, []);

  const settle = (agreed: boolean) => {
    answer.current?.(agreed);
    answer.current = null;
    setAsking(null);
  };

  const dialog = (
    <Dialog
      open={asking !== null}
      onOpenChange={(open) => (open ? undefined : settle(false))}
      title={W.dropTitle}
      line={asking?.line}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            size="small"
            onClick={() => settle(false)}
          />
          <Button
            label={asking?.action === "sign-out" ? W.dropSignOut : W.dropSwitch}
            size="small"
            variant="danger"
            onClick={() => settle(true)}
          />
        </>
      }
    />
  );

  return { confirmDrop, dialog };
}
