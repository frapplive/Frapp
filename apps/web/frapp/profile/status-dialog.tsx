"use client";

import { untilLabel } from "@repo/hooks/member-status";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import {
  CLEAR_AFTER_CHOICES,
  useCustomStatusForm,
} from "@repo/hooks/use-custom-status-form";
import { useOwnStatus } from "../shell/own-status";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { errorToast } from "@repo/ui/web/toast";

/**
 * Your own line under your status (R9bStatus's "Set a custom status",
 * R15Profile's status with an end): one line, at most 80 characters, and
 * when it clears. A small dialog of its own, as Discord and Slack do, because
 * a text field inside a menu fights the menu's typeahead and arrow keys.
 * Saving a blank line clears it; so does Clear status.
 */
export function StatusDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return open ? <StatusForm onClose={() => onOpenChange(false)} /> : null;
}

function StatusForm({ onClose }: { onClose: () => void }) {
  const own = useOwnStatus();
  const form = useCustomStatusForm({ own, onClose, errorToast });
  const { current, pending, problem } = form;
  useFailureToast(form.failure, {
    track: "custom status: not saved",
    retry: form.retry,
  });
  const endsAt = own.own?.lineEndsAt ?? null;

  return (
    <Dialog
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      changed={form.changed}
      busy={pending}
      title={WORDS.customStatus}
      line={
        current && endsAt !== null ? untilLabel(endsAt, new Date()) : undefined
      }
      actions={
        <>
          {current ? (
            <Button
              label={WORDS.clearStatus}
              size="small"
              pending={pending}
              onClick={form.clear}
            />
          ) : (
            <DialogCancel
              size="small"
              disabled={pending}
              label={WORDS.cancel}
            />
          )}
          <Button
            label={WORDS.done}
            size="small"
            variant="main"
            pending={pending}
            unmet={problem}
            onClick={form.save}
          />
        </>
      }
    >
      <form
        noValidate
        className="fr:flex fr:flex-col fr:gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          form.save();
        }}
      >
        <Field label={WORDS.status} error={problem}>
          <TextField
            size="base"
            value={form.text}
            autoFocus
            autoComplete="off"
            placeholder={WORDS.customStatusPlaceholder}
            onChange={(event) => form.setText(event.target.value)}
          />
        </Field>
        <p className="fr:-mt-3 fr:mb-0 fr:text-right fr:text-meta fr:tabular-nums fr:text-text-faint">
          {form.count}
        </p>
        <Field label={WORDS.clearAfter}>
          <Picker
            label={WORDS.clearAfter}
            value={form.clearAfter}
            options={CLEAR_AFTER_CHOICES}
            onChange={form.setClearAfter}
          />
        </Field>
      </form>
    </Dialog>
  );
}
