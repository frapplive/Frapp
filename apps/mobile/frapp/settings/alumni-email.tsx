import { useState } from "react";
import { View } from "react-native";
import { ACCOUNT_PAGE_WORDS as WORDS } from "@repo/hooks/settings-user-pages";
import {
  useAlumniEmail,
  useAlumniEmailForm,
  useRemoveAlumniEmail,
} from "@repo/hooks/use-alumni-email";
import { failureLine } from "@repo/hooks/error-copy";
import { color } from "../theme";
import { Button } from "../ui/button";
import { EmailCodeSheet } from "../ui/email-code-sheet";
import { MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Symbol } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";
import { ConfirmDelete } from "./roles-parts";

/**
 * Your email after graduation (#8922), in Settings › Account: web's
 * `apps/web/frapp/settings/alumni-email.tsx` on the phone. One row with the
 * address and its tick, whose press offers Change and Remove as a sign-in
 * method's offers Unlink, or Add while there is none.
 */
export function AlumniEmailGroup() {
  const saved = useAlumniEmail();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(false);
  const remove = useRemoveAlumniEmail();
  const form = useAlumniEmailForm({
    onSaved: () => {
      setOpen(false);
      toast({ line: WORDS.alumniEmailSaved, track: "alumni-email: saved" });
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

  return (
    <View>
      <SectionHeader title={WORDS.alumniEmail} />
      {saved.status === "loading" ? (
        <Skeleton label={WORDS.alumniEmail}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : saved.status === "error" ? (
        <ErrorCard
          title={WORDS.alumniEmailLoadFailed}
          error={saved.error}
          onRetry={saved.retry}
        />
      ) : (
        <Group setting="alumni-email">
          <Row
            size="base"
            lead={<Symbol name="email" tint={color.textMuted} />}
            title={saved.email ?? WORDS.alumniEmailNone}
            label={
              saved.email
                ? `${saved.email}, ${WORDS.alumniEmailConfirmed}`
                : undefined
            }
            onOpen={saved.email ? () => setMenu(true) : undefined}
            trailing={
              saved.email ? (
                <StatusSymbol status="done" word={WORDS.alumniEmailConfirmed} />
              ) : (
                <Button
                  size="small"
                  label={WORDS.alumniEmailAdd}
                  onPress={start}
                />
              )
            }
          />
        </Group>
      )}
      <MenuSheet
        track="alumni-email: change or remove"
        open={menu}
        onClose={() => setMenu(false)}
        title={WORDS.alumniEmail}
        label={WORDS.alumniEmail}
        entries={[
          { label: WORDS.alumniEmailChange, icon: "edit", onSelect: start },
          {
            label: WORDS.alumniEmailRemove,
            icon: "delete",
            danger: true,
            disabled: remove.isPending,
            onSelect: () => setAsking(true),
          },
        ]}
      />
      <ConfirmDelete
        open={asking}
        onClose={() => setAsking(false)}
        track="alumni-email: remove"
        words={{
          title: WORDS.alumniEmailRemoveTitle,
          body: WORDS.alumniEmailRemoveBody(saved.email ?? ""),
          action: WORDS.alumniEmailRemove,
        }}
        onConfirm={removeIt}
      />
      <EmailCodeSheet
        open={open}
        onClose={() => setOpen(false)}
        title={WORDS.alumniEmail}
        field={{
          label: WORDS.alumniEmailField,
          placeholder: WORDS.alumniEmailPlaceholder,
        }}
        form={form}
        track="alumni-email"
      />
    </View>
  );
}
