"use client";

import {
  type OnWhen,
  useWhenForm,
  type WhenTimes,
} from "@repo/hooks/when-times";
import { Button } from "@repo/ui/web/button";
import { DayAndTime } from "@repo/ui/web/day-and-time";
import {
  Dialog,
  DialogCancel,
  useDialogBusy,
  useDialogChanged,
} from "@repo/ui/web/dialog";

/**
 * A day and time of the member's own, for Send later and Remind me: the
 * phone's `WhenForm` (`apps/mobile/frapp/ui/when-menu.tsx`) in a dialog.
 */
export function WhenDialog({
  open,
  times,
  onPick,
  onClose,
}: {
  open: boolean;
  times: WhenTimes;
  onPick: OnWhen;
  onClose: () => void;
}) {
  const { words } = times;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      track={words.formTitle ?? words.title}
      title={words.formTitle ?? words.title}
    >
      {/* Mounted while open, so each opening starts afresh. */}
      {open ? (
        <WhenForm times={times} onPick={onPick} onClose={onClose} />
      ) : null}
    </Dialog>
  );
}

function WhenForm({
  times,
  onPick,
  onClose,
}: {
  times: WhenTimes;
  onPick: OnWhen;
  onClose: () => void;
}) {
  const form = useWhenForm({ times, onPick, onDone: onClose });
  useDialogChanged(form.changed);
  useDialogBusy(form.pending);
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        form.take();
      }}
    >
      <DayAndTime {...form.fields} />
      <div className="fr:flex fr:justify-end fr:gap-2">
        <DialogCancel />
        <Button
          label={times.words.commit}
          track="When commit"
          type="submit"
          variant="main"
          pending={form.pending}
          unmet={form.unmet}
        />
      </div>
    </form>
  );
}
