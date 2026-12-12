import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  ROLE_PICKER_CLOSED_CAPTION,
  rolePickerRows,
  type RolePickerPayload,
} from "@repo/chat-core/role-pickers";
import { usePickableRoles, useRoles, useSetPickedRole } from "@repo/hooks";
import { parseChapterRoles } from "@repo/hooks/chapter-roles";
import { errorCopy } from "@repo/hooks/error-copy";
import { CHAT_CARD_WORDS } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { color, space, text } from "../theme";
import { Button } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";
import { LinkButton } from "../ui/section-header";
import { toast } from "../ui/toast";
import { MORE_CARD_WORDS } from "./card-words";

/**
 * A role picker in a conversation (#4958), today's phone card in the new
 * look (R6Cards): an officer's list of Non-chapter business roles with a
 * Join or Leave beside each, as Discord's button-role bots and Slack's
 * interactive messages hand out interest roles.
 *
 * The card stores nothing per member. Each row is this viewer's
 * (`rolePickerRows` over `usePickableRoles` and the chapter's roles; a role
 * deleted since the card was posted is left out), and a tap is the Add roles
 * sheet's own write (`useSetPickedRole`). One tap at a time: every button
 * waits while a write is out or the message is still sending, says why
 * offline, and a refusal is a toast.
 */
export function RolePickerCard({
  payload,
  confirmed,
}: {
  payload: RolePickerPayload;
  /** The message is on the server: a card still sending takes no taps. */
  confirmed: boolean;
}) {
  const pickable = usePickableRoles();
  const rolesQuery = useRoles();
  const chapterRoles = useMemo(
    () => parseChapterRoles(rolesQuery.data),
    [rolesQuery.data],
  );
  const rows = useMemo(
    () => rolePickerRows(payload, pickable.roles, chapterRoles),
    [payload, pickable.roles, chapterRoles],
  );
  const setPicked = useSetPickedRole();
  const { isOffline } = useConnection();
  // The row a write is out for, which alone shows it pending.
  const [tapped, setTapped] = useState<string | null>(null);

  const pick = (id: string, name: string, join: boolean) => {
    setTapped(id);
    setPicked.mutate(
      { id, join },
      {
        onError: (error) =>
          toast({
            line: errorCopy(
              error,
              join
                ? MORE_CARD_WORDS.joinFailed(name)
                : MORE_CARD_WORDS.leaveFailed(name),
            ),
          }),
      },
    );
  };

  let body;
  // Until the viewer's own roles are read every role would read as one to
  // join, so the card waits rather than offer the wrong button.
  const heldUnknown = !pickable.heldKnown;
  if (
    (pickable.isLoading && rows.length === 0) ||
    (heldUnknown && !pickable.isError)
  ) {
    body = (
      <CardLine style={styles.state}>{MORE_CARD_WORDS.rolesLoading}</CardLine>
    );
  } else if (pickable.isError && (rows.length === 0 || heldUnknown)) {
    body = (
      <View style={[styles.state, styles.retry]}>
        <CardLine style={styles.failed}>{MORE_CARD_WORDS.rolesFailed}</CardLine>
        <LinkButton
          size="meta"
          label={CHAT_CARD_WORDS.retry}
          onPress={pickable.refetch}
        />
      </View>
    );
  } else if (rows.length === 0) {
    body = (
      <CardLine style={styles.state}>{MORE_CARD_WORDS.rolesGone}</CardLine>
    );
  } else {
    body = (
      <View style={styles.rows}>
        {rows.map((row) => (
          <View key={row.id} testID="role-picker-row" style={styles.row}>
            <View style={styles.rowText}>
              <Text numberOfLines={2} style={styles.name}>
                {emojiText(row.name, "body")}
              </Text>
              {row.action === "closed" ? (
                <CardLine>{ROLE_PICKER_CLOSED_CAPTION}</CardLine>
              ) : null}
            </View>
            {row.action === "closed" ? null : (
              <Button
                size="base"
                label={
                  row.action === "join"
                    ? MORE_CARD_WORDS.join
                    : MORE_CARD_WORDS.leave
                }
                accessibilityLabel={
                  row.action === "join"
                    ? MORE_CARD_WORDS.joinRole(row.name)
                    : MORE_CARD_WORDS.leaveRole(row.name)
                }
                unmet={isOffline ? CHAT_CARD_WORDS.offline : null}
                pending={
                  !confirmed || (setPicked.isPending && tapped === row.id)
                }
                onPress={() => {
                  // One write at a time: the rest wait for it.
                  if (setPicked.isPending) return;
                  pick(row.id, row.name, row.action === "join");
                }}
              />
            )}
          </View>
        ))}
      </View>
    );
  }

  return (
    <CardShell>
      <CardType>{MORE_CARD_WORDS.rolePicker}</CardType>
      <CardTitle text={payload.title} />
      {body}
    </CardShell>
  );
}

const styles = StyleSheet.create({
  state: { marginTop: space[1.5] },
  retry: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    gap: space[1.5],
  },
  failed: { flexShrink: 1 },
  rows: { marginTop: space[2], gap: space[2] },
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  rowText: { flex: 1, minWidth: 0, gap: space[0.5] },
  name: { ...text("body"), color: color.text },
});
