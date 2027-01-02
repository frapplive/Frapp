"use client";

import { useCallback, useRef, useState } from "react";
import { BACKWORK_UPLOAD_WORDS as W } from "@repo/hooks/backwork-upload";
import { CONTROL_WORDS } from "@repo/validation";
import { backworkDropNotice } from "@/lib/backwork-upload/session";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";

type DropAction = "switch" | "sign-out";

/**
 * Asks before a chapter switch or a sign-out drops Backwork files that
 * aren't uploaded yet (`spec/behavior/backwork.md` § Sorting an upload). The
 * upload (`lib/backwork-upload/session.ts`) ends itself when the chapter or
 * the account moves, and counts on whoever moved it having asked.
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
    const line = backworkDropNotice(action);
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
