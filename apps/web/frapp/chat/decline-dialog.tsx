"use client";

import { useEffect, useRef } from "react";
import type { useOpenRequest } from "@repo/hooks/message-requests";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * What Decline on a request asks, with the two rows that go further. It stays
 * until it is answered, so a refusal leaves it as it was.
 */
export function DeclineDialog({
  open,
  title,
  line,
  commit,
  pending,
  rows,
  confirm,
  close,
}: ReturnType<typeof useOpenRequest>["declining"]) {
  return (
    <Dialog
      track="Decline request"
      open={open}
      onOpenChange={(next) => (next ? undefined : close())}
      busy={pending}
      title={title}
      line={line}
      actions={
        <>
          <CancelFirst />
          <Button
            label={commit}
            track="Decline: confirm"
            variant="danger"
            pending={pending}
            onClick={confirm}
          />
        </>
      }
    >
      <Group>
        {rows.map(({ label, track, icon, onPress }) => (
          <Row
            key={track}
            lead={<Symbol name={icon} />}
            title={label}
            track={track}
            onOpen={pending ? undefined : onPress}
          />
        ))}
      </Group>
    </Dialog>
  );
}

/**
 * Cancel, where the keyboard starts: the rows before it go further than the
 * question does. The dialog gives the focus to its first control as it opens,
 * so this waits for that.
 */
function CancelFirst() {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    queueMicrotask(() => box.current?.querySelector("button")?.focus());
  }, []);
  return (
    <span ref={box} className="fr:contents">
      <DialogCancel />
    </span>
  );
}
