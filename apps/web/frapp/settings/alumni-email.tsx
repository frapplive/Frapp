"use client";

import { useState } from "react";
import { ACCOUNT_PAGE_WORDS as WORDS } from "@repo/hooks/settings-user-pages";
import {
  useAlumniEmail,
  useAlumniEmailForm,
  useRemoveAlumniEmail,
} from "@repo/hooks/use-alumni-email";
import { failureLine } from "@repo/hooks/error-copy";
import { Button } from "../ui/button";
import { EmailCodeDialog } from "../ui/email-code-dialog";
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
      <EmailCodeDialog
        open={open}
        onOpenChange={setOpen}
        title={WORDS.alumniEmail}
        field={{
          label: WORDS.alumniEmailField,
          placeholder: WORDS.alumniEmailPlaceholder,
        }}
        form={form}
        track="alumni-email"
      />
    </>
  );
}
