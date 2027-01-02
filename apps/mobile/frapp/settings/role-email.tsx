import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { TieredRole } from "@repo/hooks/role-tiers";
import type { RolesPageData } from "@repo/hooks/roles-page";
import {
  ROLE_EMAIL_WORDS as WORDS,
  useRemoveRoleEmail,
  useRoleEmailForm,
  type useRoleEmail,
} from "@repo/hooks/use-role-emails";
import type { RoleView } from "@repo/hooks/use-role-view";
import { LOCKED_WORDS, OFFLINE_WORD } from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { color, opacity, text } from "@repo/theme/phone";
import { EmailCode } from "@repo/ui/phone/email-code";
import { LockedValue } from "@repo/ui/phone/locked";
import { MoreMenu } from "@repo/ui/phone/menu";
import { PlateRow } from "@repo/ui/phone/plate";
import { pressTag } from "@repo/ui/phone/press-name";
import { Symbol } from "@repo/ui/phone/symbol";
import { tellAs } from "@repo/ui/phone/toast";
import { ConfirmDelete, failed } from "./roles-parts";

const tell = tellAs("role-email: line");

/**
 * The email a role keeps when its officer changes, on the role's card. The
 * President's role is locked to everyone, and its email is the President's to
 * set. Web's is `apps/web/frapp/settings/role-email.tsx`.
 */
export function RoleEmail({
  data,
  role,
  view,
  kept: { email, notGoogle },
  isOffline,
}: {
  data: RolesPageData;
  role: TieredRole;
  view: RoleView;
  kept: ReturnType<typeof useRoleEmail>;
  isOffline: boolean;
}) {
  /** The title of the sheet an address is typed in, while it is open. */
  const [typing, setTyping] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const form = useRoleEmailForm({
    roleId: role.id,
    onSaved: () => {
      setTyping(null);
      tell(WORDS.saved);
    },
    sayFailed: (line, again) => tell(line, "failed", again),
  });
  const remove = useRemoveRoleEmail(role.id);
  const type = (title: string) => {
    form.reset();
    setTyping(title);
  };

  const mayChange =
    view.editable || (data.canManage && view.wildcard && data.reach.wildcard);
  if (!mayChange) {
    return (
      <PlateRow
        label={WORDS.label}
        value={() => (
          <LockedValue why={view.lockedReason}>
            {email ?? LOCKED_WORDS.notSet}
          </LockedValue>
        )}
      />
    );
  }
  return (
    <>
      {email ? (
        <PlateRow
          label={WORDS.label}
          value={(at) => (
            <View style={styles.address}>
              <Text {...at} numberOfLines={1}>
                {email}
              </Text>
              {notGoogle ? (
                <Text style={styles.wrong}>{WORDS.notGoogle}</Text>
              ) : null}
            </View>
          )}
        >
          <MoreMenu
            size="small"
            track="role-email: more"
            label={WORDS.more(email)}
            entries={[
              {
                label: WORDS.change,
                icon: "edit",
                disabled: isOffline,
                detail: isOffline ? OFFLINE_WORD : undefined,
                onSelect: () => type(WORDS.changeTitle(role.name)),
              },
              "separator",
              {
                label: WORDS.remove,
                icon: "delete",
                danger: true,
                disabled: isOffline || remove.isPending,
                detail: isOffline ? OFFLINE_WORD : undefined,
                onSelect: () => setRemoving(true),
              },
            ]}
          />
        </PlateRow>
      ) : (
        <PlateRow
          label={WORDS.label}
          value={WORDS.add}
          around={(row) => (
            <Pressable
              {...pressTag("role-email: add")}
              accessibilityRole="button"
              accessibilityLabel={`${WORDS.label}, ${WORDS.add}`}
              accessibilityState={{ disabled: isOffline }}
              disabled={isOffline}
              onPress={() => type(WORDS.addTitle(role.name))}
              style={isOffline && styles.off}
            >
              {row}
            </Pressable>
          )}
        >
          <Symbol name="open" size="small" tint={paper.inkLight} />
        </PlateRow>
      )}
      <EmailCode
        open={typing !== null}
        onClose={() => setTyping(null)}
        title={typing ?? ""}
        line={WORDS.line}
        field={{ label: WORDS.field, placeholder: WORDS.placeholder }}
        form={form}
        track="role-email"
      />
      <ConfirmDelete
        track="role-email: remove"
        open={removing}
        onClose={() => setRemoving(false)}
        words={{
          title: WORDS.removeTitle,
          body: email ?? "",
          action: WORDS.remove,
        }}
        unmet={isOffline ? OFFLINE_WORD : null}
        onConfirm={() => {
          setRemoving(false);
          remove.mutate(undefined, {
            onError: (error) => failed(WORDS.removeFailed, error),
          });
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  address: { flexShrink: 1, alignItems: "flex-end" },
  wrong: { ...text("meta"), color: color.warn },
  off: { opacity: opacity.disabled },
});
