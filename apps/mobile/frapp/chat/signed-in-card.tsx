import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSignedInCard } from "@repo/hooks/signed-in-card";
import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { usePushReminder } from "@/lib/notifications/use-push-primer";
import { useKeyboardUp } from "@/lib/use-keyboard-up";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { IconButton } from "../ui/button";
import { useFailureToast } from "../ui/failure-toast";
import { pressState, pressTag } from "../ui/press-name";
import { Symbol, type SymbolName } from "../ui/symbol";
import { toast } from "../ui/toast";
import { useSettledAccounts } from "./signed-in-memory";

/**
 * Over a channel's composer once a member has signed in on this phone: their
 * other phone is still signed in, and this one's notifications are off, each
 * with its one press. Web's twin is `apps/web/frapp/chat/signed-in-card.tsx`.
 *
 * It reads the devices list and posts nothing to the channel. A row goes when
 * it is answered, the card once it is closed or the sign-in is days old, and
 * neither is in the way while the member types.
 */
export function SignedInCard() {
  const card = useSignedInCard({
    ...useSettledAccounts(),
    onSignedOut: (label) =>
      toast({
        line: SIGNED_IN_CARD_WORDS.signedOut(label),
        track: "signed-in-card: signed out",
      }),
  });
  useFailureToast(
    card.failed
      ? { line: SIGNED_IN_CARD_WORDS.signOutFailed, retry: true }
      : null,
    { track: "signed-in-card: sign out failed", retry: card.signOutOther },
  );
  const phone = card.other ? (
    <Row
      symbol="phoneApp"
      says={SIGNED_IN_CARD_WORDS.stillSignedIn(card.other.label)}
      action={SIGNED_IN_CARD_WORDS.signOut}
      busy={card.signingOut}
      onPress={card.signOutOther}
    />
  ) : null;
  // The push reminder is read only for someone who has just come back.
  if (card.back) return <WithNotifications phone={phone} close={card.close} />;
  return phone ? <Rows close={card.close}>{phone}</Rows> : null;
}

function WithNotifications({
  phone,
  close,
}: {
  phone: ReactNode;
  close: () => void;
}) {
  const reminder = usePushReminder();
  if (!phone && !reminder.show) return null;
  return (
    <Rows
      close={() => {
        if (reminder.show) reminder.dismiss();
        close();
      }}
    >
      {phone}
      {phone && reminder.show ? <View style={styles.hairline} /> : null}
      {reminder.show ? (
        <Row
          symbol="notificationsOff"
          says={SIGNED_IN_CARD_WORDS.notificationsOff}
          action={
            reminder.action === "settings"
              ? SIGNED_IN_CARD_WORDS.openSettings
              : SIGNED_IN_CARD_WORDS.turnOn
          }
          track="Turn on notifications"
          busy={reminder.isRequesting}
          onPress={() => void reminder.turnOn()}
        />
      ) : null}
    </Rows>
  );
}

function Rows({ close, children }: { close: () => void; children: ReactNode }) {
  if (useKeyboardUp()) return null;
  return (
    <View testID="signed-in-card" style={styles.card}>
      <View style={styles.rows}>{children}</View>
      <IconButton
        size="small"
        symbol="close"
        label={SIGNED_IN_CARD_WORDS.dismiss}
        onPress={close}
      />
    </View>
  );
}

function Row({
  symbol,
  says,
  action,
  track,
  busy,
  onPress,
}: {
  symbol: SymbolName;
  says: string;
  action: string;
  track?: string;
  busy: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.row}>
      <Symbol name={symbol} size="small" tint={color.textMuted} />
      <Text style={styles.says}>{says}</Text>
      <Pressable
        {...pressTag(track ?? action, pressState(false, busy))}
        accessibilityRole="button"
        accessibilityLabel={action}
        accessibilityState={{ busy }}
        disabled={busy}
        onPress={onPress}
        style={styles.action}
      >
        <Text style={[styles.actionWords, busy && styles.busy]}>{action}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // Solid, as the scheduled line over the same box is: messages pass under it.
  card: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: space[3],
    marginBottom: space[2],
    paddingLeft: space[3.5],
    paddingRight: space[1.5],
    borderRadius: radius.group,
    backgroundColor: color.raised,
  },
  rows: { flex: 1 },
  hairline: { borderTopWidth: 1, borderTopColor: color.line },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    minHeight: size.touch,
  },
  says: { ...text("meta"), flex: 1, color: color.textMuted },
  action: {
    minHeight: size.touch,
    justifyContent: "center",
    paddingHorizontal: space[1.5],
  },
  actionWords: {
    ...text("meta", "semibold"),
    color: color.text,
    textDecorationLine: "underline",
  },
  busy: { color: color.textFaint },
});
