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
import { EmailCodeDialog } from "../ui/email-code-dialog";
import { MoreMenu } from "@repo/ui/web/menu";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast, toast } from "@repo/ui/web/toast";
import { ConfirmDelete } from "./roles-parts";

const MARK = <Symbol name="email" size="regular" className="fr:text-text" />;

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
              label={WORDS.contactEmailAdd}
              unmet={saved.full}
              onClick={() => {
                form.reset();
                setOpen(true);
              }}
            />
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
                // Under it, not beside: an address needs the row's width.
                meta={row.preferred ? WORDS.contactEmailPreferred : undefined}
                trailing={
                  row.canPrefer || row.canRemove ? (
                    <MoreMenu
                      size="small"
                      label={WORDS.more(row.title)}
                      entries={[
                        ...(row.canPrefer
                          ? [
                              {
                                label: WORDS.contactEmailPrefer,
                                icon: "check" as const,
                                disabled: busy,
                                onSelect: () => preferIt(row.email),
                              },
                            ]
                          : []),
                        ...(row.canRemove
                          ? [
                              {
                                label: WORDS.contactEmailRemove,
                                icon: "delete" as const,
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
                  ) : undefined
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
      <EmailCodeDialog
        open={open}
        onOpenChange={setOpen}
        title={WORDS.contactEmailAdd}
        field={{
          label: WORDS.contactEmailField,
          placeholder: WORDS.contactEmailPlaceholder,
        }}
        form={form}
        track="contact-email"
      />
    </>
  );
}
