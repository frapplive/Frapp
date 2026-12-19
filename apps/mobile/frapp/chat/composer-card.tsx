import { useEffect } from "react";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import {
  composerCardEditLabel,
  composerCardLanded,
  composerCardThing,
  markComposerCardLanded,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import { COMPOSER_CARD_WORDS, eventTypeColorKeyOrNull } from "@repo/validation";
import { selectionHaptic } from "@/lib/haptics";
import {
  color,
  curve,
  elevation,
  eventTypeColor,
  motion,
  opacity,
  radius,
  size,
  space,
  text,
} from "../theme";
import { Button, IconButton } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { useAccent, useUi } from "../ui/provider";
import { ChoiceMark } from "../ui/choice-mark";
import { Symbol } from "../ui/symbol";

/**
 * The line under a waiting card about who here won't see it whole: a
 * document's "2 of 30 here can't open this" (#8187), an event's "Zach isn't
 * invited, so it shows as a private event." (#8279), with the button that
 * fixes it where the sender may (Invite, See who). Web's `WaitingCardWarn`.
 */
export type WaitingCardWarn = {
  line: string;
  action?: { label: string; onPress: () => void } | null;
};

const SETTLE = Easing.bezier(...curve[motion.signature.curve]);
const OUT = Easing.bezier(...curve[motion.micro.curve]);
const BEAT = motion.signature.duration;

/**
 * The card waiting inside the composer's box, over the words, until Send
 * (#8187; the Send in chat design, Paul 2026-12-17, boards P1 and Q1), web's
 * `WaitingCard` on the phone: the card as it will be posted, on the raised
 * surface with a brighter edge and a shadow, never a strip over the box.
 *
 * It pops in as it lands, as web's does: up from 0.9 past 1.03 to rest
 * over the first half of the signature beat, with a ring in the chapter
 * colour that fades over the whole of it, and one light tick. With reduced
 * motion on it only fades in. Each new card and each Update pops again.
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
  const { reduceMotion } = useUi();
  const accent = useAccent();
  const scale = useSharedValue(1);
  const shown = useSharedValue(1);
  const ring = useSharedValue(0);
  useEffect(() => {
    // Only its arrival pops and taps: a card already waiting shows as it is.
    if (composerCardLanded(card)) return;
    markComposerCardLanded(card);
    selectionHaptic();
    onLand?.();
    if (reduceMotion) {
      shown.set(0);
      shown.set(
        withTiming(1, {
          duration: motion.micro.duration,
          easing: OUT,
          reduceMotion: ReduceMotion.Never,
        }),
      );
      return;
    }
    const step = (to: number, share: number) =>
      withTiming(to, {
        duration: BEAT * share,
        easing: SETTLE,
        reduceMotion: ReduceMotion.Never,
      });
    scale.set(0.9);
    shown.set(0);
    scale.set(withSequence(step(1.03, 0.29), step(1, 0.29)));
    shown.set(step(1, 0.29));
    ring.set(1);
    ring.set(step(0, 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `onLand` is the host's inline callback; the arrival is keyed to the card.
  }, [card, popKey, reduceMotion, scale, shown, ring]);
  const pop = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ scale: scale.get() }],
  }));
  const glow = useAnimatedStyle(() => ({ opacity: ring.get() }));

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
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          { borderColor: accent.border, backgroundColor: accent.subtleBg },
          glow,
        ]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={editLabel}
        disabled={sending}
        onPress={onEdit}
        style={[
          face.picture ? styles.pictured : styles.body,
          stripe ? styles.striped : null,
        ]}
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
        {face.picture ? (
          <Image
            source={{ uri: face.picture.url }}
            accessibilityLabel={face.picture.title}
            contentFit="contain"
            style={[
              styles.picture,
              { aspectRatio: face.picture.width / face.picture.height },
            ]}
          />
        ) : (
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
        )}
      </Pressable>
      {warn ? (
        <View testID="composer-card-warn" style={styles.warnRow}>
          <Symbol name="lock" tint={color.warn} />
          <Text style={styles.warn}>{warn.line}</Text>
          {warn.action ? (
            <Button
              size="base"
              label={warn.action.label}
              onPress={() => {
                if (!sending) warn.action?.onPress();
              }}
            />
          ) : null}
        </View>
      ) : null}
      <View style={styles.buttons}>
        <IconButton
          symbol={card.made ? "edit" : "opens"}
          size="base"
          label={editLabel}
          onPress={() => {
            if (!sending) onEdit();
          }}
        />
        <IconButton
          symbol="close"
          size="base"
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
const BUTTONS = size.control * 2 + space[1] + space[1.5];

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
  ring: {
    position: "absolute",
    top: -space[0.5],
    bottom: -space[0.5],
    left: -space[0.5],
    right: -space[0.5],
    borderRadius: radius.group + space[0.5],
    borderWidth: 2,
  },
  body: {
    paddingVertical: space[3],
    paddingLeft: space[3.5],
    paddingRight: BUTTONS,
  },
  pictured: { padding: space[2], paddingRight: BUTTONS },
  striped: { paddingLeft: space[6] },
  stripe: {
    position: "absolute",
    top: space[3],
    bottom: space[3],
    left: space[2],
    width: space[1],
    borderRadius: radius.bar,
  },
  picture: { maxHeight: size.photo, width: "100%", borderRadius: radius.tile },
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
