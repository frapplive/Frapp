import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useViewerUserId } from "@repo/hooks/use-user";
import {
  useSignedInDevices,
  useSignOutDevice,
} from "@repo/hooks/signed-in-devices";
import { otherSignedInPhone, thisDevice } from "@repo/hooks/welcome-back";
import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { useConversationRoom } from "../../chat/screen-channel";
import { color, elevation, radius, size, space, text } from "../../theme";
import { Button, IconButton } from "../../ui/button";
import { toast } from "../../ui/toast";
import { settleSignedInCard, useWelcomeBackMemory } from "./welcome-back-memory";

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
  const userId = useViewerUserId();
  const owed = userId === cardFor;
  const devices = useSignedInDevices({ enabled: owed });
  const signOut = useSignOutDevice();
  const chrome = useConversationRoom();
  const [failed, setFailed] = useState(false);

  if (!owed || hidden || !devices.data) return null;
  const here = thisDevice(devices.data);
  const other = otherSignedInPhone(devices.data);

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
          {failed ? (
            <Text accessibilityRole="alert" style={styles.failed}>
              {SIGNED_IN_CARD_WORDS.signOutFailed}
            </Text>
          ) : null}
          {other ? (
            <View style={styles.actions}>
              <Button
                label={SIGNED_IN_CARD_WORDS.signOut}
                pending={signOut.isPending}
                onPress={() => {
                  setFailed(false);
                  signOut.mutate(other.session_id, {
                    onSuccess: () => {
                      toast({ line: SIGNED_IN_CARD_WORDS.signedOut(other.label) });
                      settleSignedInCard();
                    },
                    onError: () => setFailed(true),
                  });
                }}
              />
            </View>
          ) : null}
        </View>
        <IconButton
          size="base"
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
  failed: { ...text("meta"), color: color.bad },
  actions: { flexDirection: "row", marginTop: space[1] },
});
