"use client";

import { useState } from "react";
import {
  ROLE_EMAIL_WORDS as WORDS,
  useRemoveRoleEmail,
  useRoleEmailForm,
  type useRoleEmail,
} from "@repo/hooks/use-role-emails";
import { LOCKED_WORDS } from "@repo/validation";
import { EmailCode } from "@repo/ui/web/email-code";
import { LockedValue } from "@repo/ui/web/locked";
import { MoreMenu } from "@repo/ui/web/menu";
import { PLATE_PRESS_CLASS, PlateRow } from "@repo/ui/web/plate";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast, toast } from "@repo/ui/web/toast";
import { ConfirmDelete, failed } from "./roles-parts";

/**
 * The email a role keeps when its officer changes (#6598), on the role's card
 * under Held by: Add opens the address and its code, and one that is there has
 * Change email and Remove behind "...". The phone's is
 * `apps/mobile/frapp/settings/role-email.tsx`.
 */
export function RoleEmailRow({
  role,
  kept: { email, notGoogle },
  mayChange,
  lockedReason,
  isOffline,
}: {
  role: { id: string; name: string };
  kept: Pick<ReturnType<typeof useRoleEmail>, "email" | "notGoogle">;
  mayChange: boolean;
  lockedReason: string | null;
  isOffline: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const remove = useRemoveRoleEmail(role.id);
  const form = useRoleEmailForm({
    roleId: role.id,
    onSaved: () => {
      setOpen(false);
      toast({ line: WORDS.saved, track: "role-email: saved" });
    },
    sayFailed: (line, again) =>
      errorToast({ line, track: "role-email: failed", retry: again }),
  });
  const openForm = () => {
    form.reset();
    setOpen(true);
  };

  if (!mayChange) {
    return (
      <PlateRow label={WORDS.label}>
        <LockedValue why={lockedReason}>
          {email ?? LOCKED_WORDS.notSet}
        </LockedValue>
      </PlateRow>
    );
  }
  return (
    <>
      {email === null ? (
        <PlateRow
          label={WORDS.label}
          value={WORDS.add}
          around={(row) => (
            <button
              {...pressAttributes("role-email: add")}
              type="button"
              aria-label={`${WORDS.label}, ${WORDS.add}`}
              aria-haspopup="dialog"
              disabled={isOffline}
              className={`${PLATE_PRESS_CLASS} fr:disabled:opacity-disabled`}
              onClick={openForm}
            >
              {row}
            </button>
          )}
        >
          <Symbol name="open" size="small" />
        </PlateRow>
      ) : (
        <PlateRow
          label={WORDS.label}
          value={(atClass) => (
            <span className="fr:flex fr:min-w-0 fr:flex-col fr:items-end">
              <span className={atClass}>{email}</span>
              {notGoogle ? (
                <span className="fr:text-meta fr:text-warn">
                  {WORDS.notGoogle}
                </span>
              ) : null}
            </span>
          )}
        >
          <MoreMenu
            size="small"
            label={WORDS.more(email)}
            entries={[
              {
                label: WORDS.change,
                icon: "edit",
                disabled: isOffline,
                movesFocus: true,
                onSelect: openForm,
              },
              "separator",
              {
                label: WORDS.remove,
                icon: "delete",
                danger: true,
                disabled: isOffline || remove.isPending,
                movesFocus: true,
                onSelect: () => setAsking(true),
              },
            ]}
          />
        </PlateRow>
      )}
      <EmailCode
        open={open}
        onClose={() => setOpen(false)}
        title={
          email === null
            ? WORDS.addTitle(role.name)
            : WORDS.changeTitle(role.name)
        }
        line={WORDS.line}
        field={{ label: WORDS.field, placeholder: WORDS.placeholder }}
        form={form}
        track="role-email"
      />
      <ConfirmDelete
        open={asking}
        onOpenChange={setAsking}
        track="role-email: remove"
        words={{
          title: WORDS.removeTitle,
          body: email ?? undefined,
          action: WORDS.remove,
        }}
        onConfirm={() => {
          setAsking(false);
          remove.mutate(undefined, {
            onError: (error) => failed(WORDS.removeFailed, error),
          });
        }}
      />
    </>
  );
}
