"use client";

import { EMAIL_CODE_WORDS as WORDS } from "@repo/hooks/email-code-form";
import { Button } from "../button/button.web";
import { CodeBoxes } from "../code-boxes/code-boxes.web";
import { Dialog, DialogCancel } from "../dialog/dialog.web";
import { Field, TextField } from "../field/field.web";
import { webLook } from "../look/web";
import type { EmailCodeLook } from "./email-code.look";
import { emailCodeDrawn, type EmailCodeProps } from "./email-code.model";

const uiClass = webLook<EmailCodeLook>("email-code");

/**
 * An email address, then the code sent to it (`useEmailCodeForm`): a contact
 * email, and the school email an officer asks to join a council with.
 */
export function EmailCode({
  open,
  onClose,
  title,
  line,
  field,
  form,
  track,
}: EmailCodeProps) {
  const { step, says, wait } = emailCodeDrawn({ line, form });
  const waits = wait ? (
    <p className={uiClass("wait", { step })}>{wait}</p>
  ) : null;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      track={track}
      title={title}
      line={says}
      changed={form.changed}
      busy={form.pending}
      actions={
        <>
          {step === "address" ? (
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
      {step === "address" ? (
        <form
          noValidate
          className={uiClass("frame", { step })}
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
          {waits}
        </form>
      ) : (
        <div className={uiClass("frame", { step })}>
          <div className={uiClass("boxes")}>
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
            <p role="alert" className={uiClass("wrong")}>
              {form.error}
            </p>
          ) : null}
          {waits ?? (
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
