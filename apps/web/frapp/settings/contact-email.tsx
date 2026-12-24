"use client";

import { useState } from "react";
import { ACCOUNT_PAGE_WORDS as WORDS } from "@repo/hooks/settings-user-pages";
import {
  useContactEmailForm,
  useContactEmails,
  usePreferContactEmail,
  useRemoveContactEmail,
} from "@repo/hooks/use-contact-email";
import { failureLine } from "@repo/hooks/error-copy";
import {
  CONTACT_EMAIL_CODE_LENGTH,
  schoolCodeSentLine,
  schoolResendWaitLine,
} from "@repo/validation";
import { Button } from "../ui/button";
import { CodeBoxes } from "../ui/code-boxes";
import { Dialog, DialogCancel } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { MoreMenu } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";
import { RowValue } from "./notifications-page";
import { ConfirmDelete } from "./roles-parts";

const MARK = (
  <S.email
    aria-hidden="true"
    className="fr:size-icon fr:shrink-0 fr:text-text"
  />
);

/**
 * Contact emails (#8944), in Settings › Account: the email you sign in with
 * and any you added, the preferred one saying so, with Make preferred and
 * Remove behind "...". GitHub's, Luma's and LinkedIn's email settings are the
 * same list. The form is `useContactEmailForm`, which the phone's
 * `apps/mobile/frapp/settings/contact-email.tsx` draws too.
 */
export function ContactEmails() {
  const saved = useContactEmails();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  /** The one Remove asks about; kept while the question closes. */
  const [leaving, setLeaving] = useState("");
  const prefer = usePreferContactEmail();
  const remove = useRemoveContactEmail();
  const busy = prefer.isPending || remove.isPending;
  const form = useContactEmailForm({
    onSaved: () => {
      setOpen(false);
      toast({
        line: WORDS.contactEmailSaved,
        track: "contact-email: saved",
      });
    },
    sayFailed: (line) => errorToast({ line, track: "contact-email: failed" }),
  });

  const preferIt = (email: string) =>
    prefer.mutate(email, {
      onError: (error) =>
        errorToast({
          line: failureLine(error, WORDS.contactEmailPreferFailed),
          track: "contact-email: prefer failed",
        }),
    });
  const removeIt = () => {
    setAsking(false);
    remove.mutate(leaving, {
      onSuccess: () =>
        toast({
          line: WORDS.contactEmailRemoved,
          track: "contact-email: removed",
        }),
      onError: (error) =>
        errorToast({
          line: failureLine(error, WORDS.contactEmailRemoveFailed),
          track: "contact-email: remove failed",
        }),
    });
  };

  return (
    <>
      <SectionHeader
        title={WORDS.contactEmails}
        action={
          saved.status === "ready" ? (
            <LinkButton
              unmet={saved.full}
              onClick={() => {
                form.reset();
                setOpen(true);
              }}
            >
              {WORDS.contactEmailAdd}
            </LinkButton>
          ) : null
        }
      />
      {saved.status === "loading" ? (
        <Skeleton label={WORDS.contactEmails}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : saved.status === "error" ? (
        <ErrorCard
          title={WORDS.contactEmailsLoadFailed}
          error={saved.error}
          onRetry={saved.retry}
        />
      ) : (
        <Group>
          {saved.rows.length === 0 ? (
            <Row size="compact" lead={MARK} title={WORDS.contactEmailNone} />
          ) : (
            saved.rows.map((row) => (
              <Row
                key={row.email}
                size="compact"
                lead={MARK}
                title={row.title}
                trailing={
                  <>
                    {row.preferred ? (
                      <RowValue>{WORDS.contactEmailPreferred}</RowValue>
                    ) : null}
                    {row.canPrefer || row.canRemove ? (
                      <MoreMenu
                        size="small"
                        label={WORDS.more(row.title)}
                        entries={[
                          ...(row.canPrefer
                            ? [
                                {
                                  label: WORDS.contactEmailPrefer,
                                  icon: <S.check aria-hidden="true" />,
                                  disabled: busy,
                                  onSelect: () => preferIt(row.email),
                                },
                              ]
                            : []),
                          ...(row.canRemove
                            ? [
                                {
                                  label: WORDS.contactEmailRemove,
                                  icon: <S.delete aria-hidden="true" />,
                                  danger: true,
                                  disabled: busy,
                                  onSelect: () => {
                                    setLeaving(row.email);
                                    setAsking(true);
                                  },
                                },
                              ]
                            : []),
                        ]}
                      />
                    ) : null}
                  </>
                }
              />
            ))
          )}
        </Group>
      )}
      <ConfirmDelete
        open={asking}
        onOpenChange={setAsking}
        track="contact-email: remove"
        words={{
          title: WORDS.contactEmailRemoveTitle,
          body: leaving,
          action: WORDS.contactEmailRemove,
        }}
        onConfirm={removeIt}
      />
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={WORDS.contactEmailAdd}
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
                {WORDS.contactEmailAnother}
              </Button>
            )}
            <Button
              size="small"
              variant="main"
              track="contact-email: main"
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
            <Field label={WORDS.contactEmailField} error={form.error}>
              <TextField
                type="email"
                autoComplete="email"
                autoFocus
                placeholder={WORDS.contactEmailPlaceholder}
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
            <CodeBoxes
              value={form.code}
              length={CONTACT_EMAIL_CODE_LENGTH}
              label={WORDS.contactEmailCode}
              autoFocus
              invalid={form.error !== null}
              disabled={form.checking}
              onChange={form.setCode}
              onComplete={form.check}
            />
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
                {WORDS.contactEmailResend}
              </Button>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
