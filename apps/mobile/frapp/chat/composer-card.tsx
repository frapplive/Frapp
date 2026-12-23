import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import {
  composerCardEditLabel,
  composerCardThing,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import type { WaitingCardWarn } from "@repo/hooks/use-event-reach";
import { COMPOSER_CARD_WORDS, eventTypeColorKeyOrNull } from "@repo/validation";
import {
  color,
  elevation,
  eventTypeColor,
  opacity,
  radius,
  size,
  space,
  text,
} from "../theme";
import { Button, IconButton } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { ChoiceMark } from "../ui/choice-mark";
import { Symbol } from "../ui/symbol";
import { LandingRing, useCardLanding } from "./card-landing";

/**
 * The card waiting inside the composer's box, over the words, until Send
 * (#8187; the Send in chat design, Paul 2026-12-17, boards P1 and Q1), web's
 * `WaitingCard` on the phone: the card as it will be posted, on the raised
 * surface with a brighter edge and a shadow, never a strip over the box. It
 * pops in as it lands (`useCardLanding`). A GIF is a picture and not a card:
 * it waits as a photo does (`WaitingGif`).
 *
 * The pencil and the X sit on its top corner. A press on the card is the
 * pencil's: the form again, filled in, for a card the plus made.
 */
export function WaitingCard({
  card,
  popKey,
  sending,
  warn = null,
  onEdit,
  onRemove,
  onLand,
}: {
  card: ComposerCard;
  /** Changes with each new card or Update: the card pops again. */
  popKey: string;
  /** On its way with Send: dimmed in place. */
  sending: boolean;
  /** Runs once as the card lands: the words field takes the focus. */
  onLand?: () => void;
  /** Who here won't see it whole, under a rule at its foot. */
  warn?: WaitingCardWarn | null;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { pop, glow } = useCardLanding(card, popKey, onLand);
  const thing = composerCardThing(card);
  const editLabel = composerCardEditLabel(card);
  const { face } = card;
  const stripe =
    card.kind === "event"
      ? (eventTypeColorKeyOrNull(face.colour ?? null) ?? "plain")
      : null;
  return (
    <Animated.View
      testID="composer-card"
      style={[styles.card, sending && styles.sending, pop]}
    >
      <LandingRing glow={glow} corner="card" />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={editLabel}
        disabled={sending}
        onPress={onEdit}
        style={[styles.body, stripe ? styles.striped : null]}
      >
        {stripe ? (
          <View
            style={[
              styles.stripe,
              {
                backgroundColor:
                  stripe === "plain"
                    ? color.lineStrong
                    : eventTypeColor[stripe],
              },
            ]}
          />
        ) : null}
        <View style={styles.face}>
          {face.mark ? (
            <Symbol name={face.mark} tint={color.textMuted} />
          ) : null}
          <View style={styles.words}>
            {face.type ? <Text style={styles.type}>{face.type}</Text> : null}
            <Text style={styles.title}>{emojiText(face.title, "body")}</Text>
            {face.options?.length ? (
              <View style={styles.options}>
                {face.options.map((option, index) => (
                  // Options may repeat while the form is still filled in.
                  <View key={index} style={styles.option}>
                    <ChoiceMark
                      shape={face.multiple ? "square" : "round"}
                      checked={false}
                    />
                    <Text numberOfLines={1} style={styles.optionWords}>
                      {emojiText(option, "meta")}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {face.meta ? <Text style={styles.meta}>{face.meta}</Text> : null}
          </View>
        </View>
      </Pressable>
      {warn ? (
        <View testID="composer-card-warn" style={styles.warnRow}>
          <Symbol name="lock" tint={color.warn} />
          <Text style={styles.warn}>{warn.line}</Text>
          {warn.action ? (
            <Button
              track="composer-card: action label"
              size="small"
              label={warn.action.label}
              pending={sending}
              onPress={() => warn.action?.onPress()}
            />
          ) : null}
        </View>
      ) : null}
      <View style={styles.buttons}>
        <IconButton
          track="composer-card: edit label"
          symbol={card.made ? "edit" : "opens"}
          size="small"
          label={editLabel}
          onPress={() => {
            if (!sending) onEdit();
          }}
        />
        <IconButton
          track="composer-card: remove"
          symbol="close"
          size="small"
          label={COMPOSER_CARD_WORDS.remove(thing)}
          onPress={() => {
            if (!sending) onRemove();
          }}
        />
      </View>
    </Animated.View>
  );
}

/** Room on the right for the pencil and the X over the words. */
const BUTTONS = size.controlSmall * 2 + space[1] + space[1.5];

const styles = StyleSheet.create({
  card: {
    marginHorizontal: space[1.5],
    marginTop: space[1.5],
    maxWidth: size.dialog,
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.cardWaitingEdge,
    backgroundColor: color.held,
    ...elevation("cardWaiting"),
  },
  sending: { opacity: opacity.inFlight },
  body: {
    paddingVertical: space[3],
    paddingLeft: space[3.5],
    paddingRight: BUTTONS,
  },
  striped: { paddingLeft: space[6] },
  stripe: {
    position: "absolute",
    top: space[3],
    bottom: space[3],
    left: space[2],
    width: space[1],
    borderRadius: radius.bar,
  },
  face: { flexDirection: "row", gap: space[2.5] },
  words: { flex: 1, minWidth: 0 },
  type: { ...text("small", "semibold"), color: color.textMuted },
  title: { ...text("body", "semibold"), color: color.text },
  options: { marginTop: space[1.5], gap: space[1] },
  option: { flexDirection: "row", alignItems: "center", gap: space[2] },
  optionWords: { ...text("meta"), color: color.text, flexShrink: 1 },
  meta: { ...text("meta"), color: color.textMuted, marginTop: space[1] },
  warnRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    marginHorizontal: space[3.5],
    marginBottom: space[3],
    paddingTop: space[2.5],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  warn: { ...text("meta"), color: color.warn, flex: 1, minWidth: 0 },
  buttons: {
    position: "absolute",
    top: space[1.5],
    right: space[1.5],
    flexDirection: "row",
    gap: space[1],
  },
});
