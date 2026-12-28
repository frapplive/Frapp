import { color, composerAnatomy, size } from "@repo/theme/phone";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Button } from "../button/button.phone";
import {
  CardLine,
  CardTitle,
  CardType,
  ChatCardStripe,
} from "../chat-card/chat-card.phone";
import { ChoiceMark } from "../choice-mark/choice-mark.phone";
import { emojiText } from "../emoji/emoji.phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { LandingRing, useLanding } from "../landing/landing.phone";
import { chapterLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { waitingCardLook } from "./waiting-card.look";
import { waitingCardDrawn, type WaitingCardProps } from "./waiting-card.model";

const useLook = chapterLook(waitingCardLook);

/**
 * The card waiting inside the message box, over the words, until Send (#8187;
 * Paul, 2026-12-17): the card as it will be posted. It pops in as it lands
 * (`useLanding`). A GIF is a picture and not a card: it waits as a photo does
 * (`WaitingGif`).
 *
 * A press on the card is the pencil's: the same form, filled in, for a card
 * the plus made; Open for an item sent here, which already exists.
 */
export function WaitingCard({
  card,
  popKey,
  sending,
  warn = null,
  onEdit,
  onRemove,
  onLand,
}: WaitingCardProps & {
  /** Runs once as the card lands: the words field takes the focus. */
  onLand?: () => void;
}) {
  const { pop, glow } = useLanding({ card, popKey, onLand });
  const ui = useLook();
  const drawn = waitingCardDrawn(card);
  return (
    // Its landing fades it in, so what dims it is a view of its own.
    <Animated.View style={pop}>
      <View {...ui("frame", { now: sending ? "sending" : undefined })}>
        <LandingRing glow={glow} around="card" />
        {/* A press anywhere on the card is the pencil's, which a screen
            reader has beside it. */}
        <Pressable
          {...pressTag("composer-card: open")}
          accessible={false}
          importantForAccessibility="no"
          disabled={sending}
          onPress={onEdit}
          style={styles.whole}
        />
        <View {...ui("top")} pointerEvents="box-none">
          <View {...ui("says", { holds: drawn.holds })} pointerEvents="none">
            {drawn.stripe ? <ChatCardStripe stripe={drawn.stripe} /> : null}
            {drawn.mark ? (
              <Symbol name={drawn.mark} tint={color.textMuted} />
            ) : null}
            <View {...ui("words")}>
              {drawn.type ? <CardType>{drawn.type}</CardType> : null}
              <CardTitle text={drawn.title} />
              {drawn.options.length > 0 ? (
                <View {...ui("options")}>
                  {drawn.options.map((option, index) => (
                    // Options may repeat while the form is still filled in.
                    <View key={index} {...ui("option")}>
                      <ChoiceMark shape={drawn.choice} checked={false} />
                      <Text {...ui("optionWords")} numberOfLines={1}>
                        {emojiText(option, "meta")}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
              {drawn.meta ? (
                <CardLine over="near">{drawn.meta}</CardLine>
              ) : null}
            </View>
          </View>
          <View {...ui("buttons")}>
            <IconButton
              symbol={drawn.editSymbol}
              track="composer-card: edit label"
              label={drawn.editSays}
              size="small"
              disabled={sending}
              onPress={onEdit}
            />
            <IconButton
              symbol={composerAnatomy.glyph.remove}
              track="composer-card: remove"
              label={drawn.removeSays}
              size="small"
              disabled={sending}
              onPress={onRemove}
            />
          </View>
        </View>
        {warn ? (
          <View {...ui("foot")} pointerEvents="box-none">
            <View {...ui("warn")} pointerEvents="box-none">
              <Symbol name="lock" tint={color.warn} />
              <Text {...ui("warnWords")}>{warn.line}</Text>
              {warn.action ? (
                <Button
                  label={warn.action.label}
                  track="composer-card: action label"
                  size="small"
                  pending={sending}
                  onPress={warn.action.onPress}
                />
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  whole: { ...StyleSheet.absoluteFill, minHeight: size.touch },
});
