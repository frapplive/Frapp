"use client";

import {
  CONTROL_WORDS,
  INTEREST_FORM_LABEL_MAX_LENGTH,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { Field, TextField } from "@repo/ui/web/field";

const FORM = "recruitment-new-code";

/**
 * A new code's one question, where it's for, in a centred dialog: a chapter's
 * Sign-ups and a council's Sign-up form ask it alike.
 */
export function CodeNameDialog({
  open,
  onClose,
  title,
  line,
  field,
  placeholder,
  action,
  value,
  onChange,
  problem,
  pending,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  line?: string;
  field: string;
  placeholder?: string;
  action: string;
  value: string;
  onChange: (value: string) => void;
  problem: string | null;
  pending: boolean;
  onSave: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      track="code-name-dialog: new code"
      title={title}
      line={line}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            onClick={onClose}
          />
          <Button
            label={action}
            track="code-name-dialog: add code"
            type="submit"
            form={FORM}
            variant="main"
            pending={pending}
            unmet={value.trim() ? null : field}
          />
        </>
      }
    >
      <form
        id={FORM}
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <Field label={field} error={problem}>
          <TextField
            value={value}
            autoFocus
            autoComplete="off"
            maxLength={INTEREST_FORM_LABEL_MAX_LENGTH}
            placeholder={placeholder}
            onChange={(event) => onChange(event.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
