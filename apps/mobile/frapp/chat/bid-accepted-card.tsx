import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type { ChatMessage } from "@repo/chat-core/types";
import { BID_WORDS } from "@repo/validation";
import { BID_LOCAL_WORDS } from "../onboarding/bid/bid-local-words";
import { channelPath } from "../shell/places";
import { color, elevation, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { useAccent } from "../ui/provider";

/**
 * The `bid_accepted` payload (#6561, `BidWelcomeService`).
 * TODO(#6561): move the reader to `@repo/chat-core`'s `readDrawnCard`, so
 * web and the phone read it from one place.
 */
export type BidAcceptedPayload = {
  candidate_id: string | null;
  display_name: string;
  class_id: string | null;
  class_name: string | null;
  class_yes: number;
  class_size: number;
  class_channel_id: string | null;
};

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
const words = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/** The card's payload, or null when it isn't one this build can draw. */
export function readBidAcceptedPayload(
  message: Pick<ChatMessage, "kind" | "payload" | "is_deleted">,
): BidAcceptedPayload | null {
  if (message.kind !== "bid_accepted" || message.is_deleted) return null;
  const payload = message.payload;
  if (!payload || typeof payload !== "object") return null;
  const name = words(payload.display_name);
  if (!name) return null;
  return {
    candidate_id: words(payload.candidate_id),
    display_name: name,
    class_id: words(payload.class_id),
    class_name: words(payload.class_name),
    class_yes: count(payload.class_yes),
    class_size: count(payload.class_size),
    class_channel_id: words(payload.class_channel_id),
  };
}

/** The most rooms the card's floor draws; a bigger class shows its count only. */
const FLOOR_ROOMS_MAX = 12;

/**
 * The # Rush card (`N-BidStates`, "The # Rush card"; Cutover 4.3, #6561):
 * what officers see when a bid is accepted. The ground floor of the house,
 * the class's rooms in a row with the yeses lit and the newest one ringed in
 * the chapter's colour, "Leo Park said yes", "Spring 2027 · 3 of 5", and Say
 * welcome, which opens the class's channel. The payload carries counts, not
 * the class's faces, so the rooms are drawn without faces.
 *
 * With no class channel (none made yet, or a build before it) Say welcome
 * is left out: the card still says who said yes.
 */
export function BidAcceptedCard({ payload }: { payload: BidAcceptedPayload }) {
  const router = useRouter();
  const accent = useAccent();
  const of = Math.max(payload.class_size, payload.class_yes);
  const lit = Math.min(payload.class_yes, of);
  const rooms = of > 0 && of <= FLOOR_ROOMS_MAX ? of : 0;
  const title = BID_LOCAL_WORDS.saidYes(payload.display_name);
  const detail = BID_LOCAL_WORDS.classCount(payload.class_name, lit, of);
  const channelId = payload.class_channel_id;
  return (
    <View
      testID="bid-accepted-card"
      accessible={!channelId}
      accessibilityLabel={
        channelId
          ? undefined
          : BID_WORDS.rushCard(
              payload.display_name,
              payload.class_name,
              lit,
              of,
            )
      }
      style={styles.card}
    >
      {rooms > 0 ? (
        <View
          style={styles.floor}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {Array.from({ length: rooms }, (_, index) => {
            const yes = index < lit;
            const newest = index === lit - 1;
            return (
              <View
                key={index}
                testID={yes ? "bid-card-room-lit" : "bid-card-room-out"}
                style={[
                  styles.room,
                  yes ? styles.roomLit : styles.roomOut,
                  newest && { borderColor: accent.primary, borderWidth: 2 },
                ]}
              />
            );
          })}
        </View>
      ) : null}
      <View style={styles.words}>
        <Text style={styles.title}>{title}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      {channelId ? (
        <Button
          size="base"
          variant="quiet"
          label={BID_WORDS.sayWelcome}
          accessibilityLabel={BID_LOCAL_WORDS.rushCardLabel(
            BID_WORDS.rushCard(
              payload.display_name,
              payload.class_name,
              lit,
              of,
            ),
          )}
          onPress={() => router.push(channelPath(channelId))}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: "flex-start",
    gap: space[3],
    marginVertical: space[2],
    marginHorizontal: size.screenInset,
    padding: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  floor: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[1],
    padding: space[2],
    borderRadius: radius.tile,
    borderWidth: 1,
    borderColor: color.houseEdge,
    backgroundColor: color.pane,
  },
  room: {
    width: size.faceSmall,
    height: size.faceSmall,
    borderRadius: radius.tile,
    borderWidth: 1,
  },
  roomLit: {
    backgroundColor: color.houseLit,
    borderColor: color.houseLitEdge,
    ...elevation("roomGlow"),
  },
  roomOut: {
    borderStyle: "dashed",
    backgroundColor: color.houseDark,
    borderColor: color.houseDarkEdge,
  },
  words: { gap: space[0.5] },
  title: { ...text("label", "semibold"), color: color.text },
  detail: { ...text("meta"), color: color.textMuted },
});
