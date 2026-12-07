"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOpenerFocus } from "@/components/shared/dialog-opener-focus";
import { PointsAdjustmentForm } from "./points-adjustment-form";

type PointsAdjustmentDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdjusted?: () => Promise<void> | void;
  /** The member it was opened from; named in the title and not asked for. */
  member?: { userId: string; name: string };
  /**
   * `useGatedDialog`'s `contentProps.onCloseAutoFocus`. The parent owns `open`
   * and this component owns the content, so the gate's close-focus has to be
   * passed in: without it a dialog the gate closed (a revoked subscription, a
   * dropped connection) would skip the Adjust points button, which just went
   * `disabled`, and land on the page's main landmark instead of on the notice
   * or the connection pill that says why it closed.
   */
  onCloseAutoFocus?: (event: Event) => void;
};

/**
 * The Points page's Adjust points dialog. The form is `PointsAdjustmentForm`,
 * which the chat composer's + card hosts too (#3983); this only draws the
 * dialog around it. The form unmounts with the dialog, so each open starts a
 * new adjustment with a fresh idempotency key.
 */
export function PointsAdjustmentDialog({
  open,
  onOpenChange,
  onAdjusted,
  member,
  onCloseAutoFocus,
}: PointsAdjustmentDialogProps) {
  // Opened from a button's `onClick`, with no `DialogTrigger`, so Radix has
  // nothing to hand focus back to and would drop it to `<body>` (#2613). Focus
  // goes back to the button that opened it, unless the gate already placed it.
  const returnFocus = useOpenerFocus(open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/*
        No description: the one it had restated what the required Reason field
        already says. `aria-describedby={undefined}` tells Radix the omission is
        deliberate, so it does not warn about a missing `Description`.
      */}
      <DialogContent
        className="sm:max-w-lg"
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event);
          returnFocus(event);
        }}
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>
            {member ? `Adjust ${member.name}'s points` : "Adjust points"}
          </DialogTitle>
        </DialogHeader>
        <PointsAdjustmentForm
          layout="dialog"
          onAdjusted={onAdjusted}
          member={member}
          onDone={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
