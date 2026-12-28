"use client";

import { EMAIL_CODE_WORDS as WORDS, type EmailCodeForm } from "@repo/hooks";
import { schoolCodeSentLine, schoolResendWaitLine } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { CodeBoxes } from "@repo/ui/web/code-boxes";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { Field, TextField } from "@repo/ui/web/field";

/**
 * An email address, then the code sent to it (`useEmailCodeForm`): a contact
 * email, and the school email an officer asks to join a council with. The phone's is `apps/mobile/frapp/ui/email-code-sheet.tsx`.
 */
export function EmailCodeDialog({
  open,
  onOpenChange,
  title,
  line,
  field,
  form,
  track,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Under the title while the address is typed. */
  line?: string;
  field: { label: string; placeholder: string };
  form: EmailCodeForm;
  track: string;
}) {
  const { sentTo } = form;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      track={track}
      title={title}
      line={sentTo === null ? line : schoolCodeSentLine(sentTo)}
      changed={form.changed}
      busy={form.pending}
      actions={
        <>
          {sentTo === null ? (
            <DialogCancel size="small" />
          ) : (
            <Button
              label={WORDS.another}
              size="small"
              disabled={form.pending}
              onClick={form.useAnother}
            />
          )}
          <Button
            label={form.main.label}
            size="small"
            variant="main"
            track={`${track}: main`}
            unmet={form.main.unmet}
            pending={form.pending}
            onClick={form.main.press}
          />
        </>
      }
    >
      {sentTo === null ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            form.main.press();
          }}
        >
          <Field label={field.label} error={form.error}>
            <TextField
              type="email"
              autoComplete="email"
              autoFocus
              placeholder={field.placeholder}
              value={form.email}
              onChange={(event) => form.setEmail(event.target.value)}
            />
          </Field>
          {form.wait > 0 ? (
            <p className="fr:mt-2 fr:mb-0 fr:text-meta fr:text-text-faint">
              {schoolResendWaitLine(form.wait)}
            </p>
          ) : null}
        </form>
      ) : (
        <div className="fr:flex fr:flex-col fr:items-center fr:gap-3">
          <div className="fr:w-full">
            <CodeBoxes
              value={form.code}
              length={form.codeLength}
              label={WORDS.code}
              autoFocus
              invalid={form.error !== null}
              checking={form.checking}
              onChange={form.setCode}
              onComplete={form.check}
            />
          </div>
          {form.error ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {form.error}
            </p>
          ) : null}
          {form.wait > 0 ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-faint">
              {schoolResendWaitLine(form.wait)}
            </p>
          ) : (
            <Button
              label={WORDS.resend}
              variant="plain"
              size="small"
              disabled={form.pending}
              onClick={form.resend}
            />
          )}
        </div>
      )}
    </Dialog>
  );
}
