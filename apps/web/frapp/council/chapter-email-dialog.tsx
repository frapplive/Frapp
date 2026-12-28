"use client";

import type { ChapterEmailForm } from "@repo/hooks";
import { COUNCIL_CHAPTERS_COPY as COPY } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { Field, TextField } from "@repo/ui/web/field";

/**
 * Whose email the invite goes to, for a chapter that isn't on Frapp yet
 * (#9071, `useChapterEmailForm`). The phone's is
 * `apps/mobile/frapp/council/chapter-email-sheet.tsx`.
 */
export function ChapterEmailDialog({ form }: { form: ChapterEmailForm }) {
  return (
    <Dialog
      track="Invite a chapter by email"
      open={form.chapter !== null}
      onOpenChange={(open) => !open && form.close()}
      title={form.title}
      changed={form.changed}
      busy={form.pending}
      actions={
        <>
          <DialogCancel size="small" />
          <Button
            label={COPY.sendInvite}
            size="small"
            variant="main"
            track="Invite a chapter by email: main"
            unmet={form.unmet}
            pending={form.pending}
            onClick={form.send}
          />
        </>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          form.send();
        }}
      >
        <Field label={COPY.officerEmail}>
          <TextField
            type="email"
            // Somebody else's address, never the one this browser knows.
            autoComplete="off"
            autoFocus
            value={form.email}
            onChange={(event) => form.setEmail(event.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
