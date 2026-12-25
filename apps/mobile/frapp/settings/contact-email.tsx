import { useState } from "react";
import { View } from "react-native";
import { ACCOUNT_PAGE_WORDS as WORDS } from "@repo/hooks/settings-user-pages";
import {
  useContactEmailForm,
  useContactEmails,
  usePreferContactEmail,
  useRemoveContactEmail,
  type ContactEmailRow,
} from "@repo/hooks/use-contact-email";
import { failureLine } from "@repo/hooks/error-copy";
import { color } from "@repo/theme/phone";
import { EmailCodeSheet } from "../ui/email-code-sheet";
import { MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";
import { ConfirmDelete } from "./roles-parts";

/**
 * Contact emails (#8944), in Settings › Account: web's
 * `apps/web/frapp/settings/contact-email.tsx` on the phone. A row's press
 * offers Make preferred and Remove, as a sign-in method's offers Unlink.
 */
export function ContactEmailsGroup() {
  const saved = useContactEmails();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(false);
  /** The row pressed; kept while its menu or question closes. */
  const [picked, setPicked] = useState<ContactEmailRow | null>(null);
  const prefer = usePreferContactEmail();
  const remove = useRemoveContactEmail();
  const busy = prefer.isPending || remove.isPending;
  const form = useContactEmailForm({
    onSaved: () => {
      setOpen(false);
      toast({ line: WORDS.contactEmailSaved, track: "contact-email: saved" });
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
  const removeIt = (email: string) => {
    setAsking(false);
    remove.mutate(email, {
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
    <View>
      <SectionHeader
        title={WORDS.contactEmails}
        action={
          saved.status === "ready" ? (
            <LinkButton
              label={WORDS.contactEmailAdd}
              unmet={saved.full}
              onPress={() => {
                form.reset();
                setOpen(true);
              }}
            />
          ) : undefined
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
        <Group setting="contact-emails">
          {saved.rows.length === 0 ? (
            <Row
              size="base"
              lead={<Symbol name="email" tint={color.textMuted} />}
              title={WORDS.contactEmailNone}
            />
          ) : (
            saved.rows.map((row) => (
              <Row
                key={row.email}
                size="base"
                lead={<Symbol name="email" tint={color.textMuted} />}
                title={row.title}
                label={
                  row.preferred
                    ? `${row.title}, ${WORDS.contactEmailPreferred}`
                    : undefined
                }
                track="contact-email: open"
                onOpen={
                  row.canPrefer || row.canRemove
                    ? () => {
                        setPicked(row);
                        setMenu(true);
                      }
                    : undefined
                }
                // Under it, not beside: an address needs the row's width.
                meta={row.preferred ? WORDS.contactEmailPreferred : undefined}
              />
            ))
          )}
        </Group>
      )}
      <MenuSheet
        track="contact-email: prefer or remove"
        open={menu}
        onClose={() => setMenu(false)}
        title={picked?.title ?? ""}
        label={picked?.title ?? ""}
        entries={
          picked
            ? [
                ...(picked.canPrefer
                  ? [
                      {
                        label: WORDS.contactEmailPrefer,
                        icon: "check" as const,
                        disabled: busy,
                        onSelect: () => preferIt(picked.email),
                      },
                    ]
                  : []),
                ...(picked.canRemove
                  ? [
                      {
                        label: WORDS.contactEmailRemove,
                        icon: "delete" as const,
                        danger: true,
                        disabled: busy,
                        onSelect: () => setAsking(true),
                      },
                    ]
                  : []),
              ]
            : []
        }
      />
      <ConfirmDelete
        open={asking}
        onClose={() => setAsking(false)}
        track="contact-email: remove"
        words={{
          title: WORDS.contactEmailRemoveTitle,
          body: picked?.email ?? "",
          action: WORDS.contactEmailRemove,
        }}
        onConfirm={() => picked && removeIt(picked.email)}
      />
      <EmailCodeSheet
        open={open}
        onClose={() => setOpen(false)}
        title={WORDS.contactEmailAdd}
        field={{
          label: WORDS.contactEmailField,
          placeholder: WORDS.contactEmailPlaceholder,
        }}
        form={form}
        track="contact-email"
      />
    </View>
  );
}
