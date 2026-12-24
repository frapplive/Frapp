"use client";

import { useState } from "react";
import { ACCOUNT_PAGE_WORDS as WORDS } from "@repo/hooks/settings-user-pages";
import {
  useAlumniEmail,
  useAlumniEmailForm,
  useRemoveAlumniEmail,
} from "@repo/hooks/use-alumni-email";
import { failureLine } from "@repo/hooks/error-copy";
import {
  ALUMNI_EMAIL_CODE_LENGTH,
  schoolCodeSentLine,
  schoolResendWaitLine,
} from "@repo/validation";
import { Button } from "../ui/button";
import { CodeBoxes } from "../ui/code-boxes";
import { Dialog, DialogCancel } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { MoreMenu } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";
import { ConfirmDelete } from "./roles-parts";

/**
 * Your email after graduation (#8922), in Settings › Account: one row with
 * the address, its tick, and Change and Remove behind "...", or Add while
 * there is none. The form is `useAlumniEmailForm`, which the phone's
 * `apps/mobile/frapp/settings/alumni-email.tsx` draws too.
 */
export function AlumniEmailRow() {
  const saved = useAlumniEmail();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const remove = useRemoveAlumniEmail();
  const form = useAlumniEmailForm({
    onSaved: () => {
      setOpen(false);
      toast({
        line: WORDS.alumniEmailSaved,
        track: "alumni-email: saved",
      });
    },
    sayFailed: (line) => errorToast({ line, track: "alumni-email: failed" }),
  });
  const start = () => {
    form.reset();
    setOpen(true);
  };

  const removeIt = () => {
    setAsking(false);
    remove.mutate(undefined, {
      onSuccess: () =>
        toast({
          line: WORDS.alumniEmailRemoved,
          track: "alumni-email: removed",
        }),
      onError: (error) =>
        errorToast({
          line: failureLine(error, WORDS.alumniEmailRemoveFailed),
          track: "alumni-email: remove failed",
        }),
    });
  };

  if (saved.status === "loading") {
    return (
      <Skeleton label={WORDS.alumniEmail}>
        <Group>
          <SkeletonRow lead="none" size="compact" />
        </Group>
      </Skeleton>
    );
  }
  if (saved.status === "error") {
    return (
      <ErrorCard
        title={WORDS.alumniEmailLoadFailed}
        error={saved.error}
        onRetry={saved.retry}
      />
    );
  }
  return (
    <>
      <Group>
        <Row
          size="compact"
          lead={
            <S.email
              aria-hidden="true"
              className="fr:size-icon fr:shrink-0 fr:text-text"
            />
          }
          title={saved.email ?? WORDS.alumniEmailNone}
          trailing={
            saved.email ? (
              <>
                <StatusSymbol status="done" word={WORDS.alumniEmailConfirmed} />
                <MoreMenu
                  size="small"
                  label={WORDS.more(WORDS.alumniEmail)}
                  entries={[
                    {
                      label: WORDS.alumniEmailChange,
                      icon: <S.edit aria-hidden="true" />,
                      onSelect: start,
                    },
                    {
                      label: WORDS.alumniEmailRemove,
                      icon: <S.delete aria-hidden="true" />,
                      danger: true,
                      disabled: remove.isPending,
                      onSelect: () => setAsking(true),
                    },
                  ]}
                />
              </>
            ) : (
              <Button size="small" onClick={start}>
                {WORDS.alumniEmailAdd}
              </Button>
            )
          }
        />
      </Group>
      <ConfirmDelete
        open={asking}
        onOpenChange={setAsking}
        track="alumni-email: remove"
        words={{
          title: WORDS.alumniEmailRemoveTitle,
          body: WORDS.alumniEmailRemoveBody(saved.email ?? ""),
          action: WORDS.alumniEmailRemove,
        }}
        onConfirm={removeIt}
      />
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={WORDS.alumniEmail}
        line={
          form.sentTo === null ? undefined : schoolCodeSentLine(form.sentTo)
        }
        changed={form.changed}
        busy={form.pending}
        actions={
          <>
            {form.sentTo === null ? (
              <DialogCancel size="small" />
            ) : (
              <Button
                size="small"
                disabled={form.pending}
                onClick={form.useAnother}
              >
                {WORDS.alumniEmailAnother}
              </Button>
            )}
            <Button
              size="small"
              variant="main"
              track="alumni-email: main"
              unmet={form.main.unmet}
              pending={form.pending}
              onClick={form.main.press}
            >
              {form.main.label}
            </Button>
          </>
        }
      >
        {form.sentTo === null ? (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              form.main.press();
            }}
          >
            <Field label={WORDS.alumniEmailField} error={form.error}>
              <TextField
                type="email"
                autoComplete="email"
                autoFocus
                placeholder={WORDS.alumniEmailPlaceholder}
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
                length={ALUMNI_EMAIL_CODE_LENGTH}
                label={WORDS.alumniEmailCode}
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
                variant="plain"
                size="small"
                disabled={form.pending}
                onClick={form.resend}
              >
                {WORDS.alumniEmailResend}
              </Button>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
