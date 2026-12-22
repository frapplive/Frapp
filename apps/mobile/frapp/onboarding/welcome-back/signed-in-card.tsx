import { StyleSheet, Text, View } from "react-native";
import { useViewerUserId } from "@repo/hooks/use-user";
import { useSignedInCard } from "@repo/hooks/welcome-back-gate";
import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { useConversationRoom } from "../../chat/screen-channel";
import { color, elevation, radius, size, space, text } from "../../theme";
import { Button, IconButton } from "../../ui/button";
import { useFailureToast } from "../../ui/failure-toast";
import { toast } from "../../ui/toast";
import {
  settleSignedInCard,
  useWelcomeBackMemory,
} from "./welcome-back-memory";

/**
 * "Signed in on this iPhone" (Cutover 4.6, #6564; `M-Phone` 5): the card the
 * first channel shows once after Welcome back, web's `signed-in-card.tsx`.
 * Client-only: it reads the devices list and posts nothing to the channel.
 * When another phone of the member's is still signed in it names it ("Your
 * iPhone 13 is still signed in.") and offers a plain Sign it out
 * (`useSignOutDevice`), never red: the same as Settings' Signed-in devices.
 * Dismissing it, or signing the old phone out, settles it for good.
 *
 * It floats over the top of the messages, as the Important line does, and
 * gives way to that line and to a jump.
 */
export function SignedInCard({ hidden }: { hidden: boolean }) {
  const { cardFor } = useWelcomeBackMemory();
  // Nothing is read unless this phone owes someone the card.
  return cardFor ? <OwedCard cardFor={cardFor} hidden={hidden} /> : null;
}

function OwedCard({ cardFor, hidden }: { cardFor: string; hidden: boolean }) {
  const chrome = useConversationRoom();
  const card = useSignedInCard(cardFor, useViewerUserId(), (label) => {
    toast({
      line: SIGNED_IN_CARD_WORDS.signedOut(label),
      track: "signed-in-card: signed out",
    });
    settleSignedInCard();
  });
  useFailureToast(
    card.failed
      ? { line: SIGNED_IN_CARD_WORDS.signOutFailed, retry: true }
      : null,
    { track: "signed-in-card: sign out failed", retry: card.signOutOther },
  );
  if (hidden || !card.ready) return null;
  const { here, other } = card;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.place, { top: chrome.top + space[2] }]}
    >
      <View style={styles.card} testID="signed-in-card">
        <View style={styles.words}>
          <Text style={styles.title}>
            {SIGNED_IN_CARD_WORDS.phoneTitle(here?.label)}
          </Text>
          <Text style={styles.line}>
            {other
              ? SIGNED_IN_CARD_WORDS.stillSignedIn(other.label)
              : SIGNED_IN_CARD_WORDS.plain}
          </Text>
          {other ? (
            <View style={styles.actions}>
              <Button
                label={SIGNED_IN_CARD_WORDS.signOut}
                pending={card.signingOut}
                onPress={card.signOutOther}
              />
            </View>
          ) : null}
        </View>
        <IconButton
          size="small"
          symbol="close"
          label={SIGNED_IN_CARD_WORDS.dismiss}
          onPress={settleSignedInCard}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  place: {
    position: "absolute",
    left: 0,
    right: 0,
    paddingHorizontal: size.screenInset,
    zIndex: 1,
  },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[2],
    padding: space[3],
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.float,
    ...elevation("bar"),
  },
  words: { flex: 1, gap: space[1] },
  title: { ...text("label", "semibold"), color: color.text },
  line: { ...text("meta"), color: color.textMuted },
  actions: { flexDirection: "row", marginTop: space[1] },
});
