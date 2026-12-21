import { Image } from "expo-image";
import { Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import {
  composerCardEditLabel,
  composerCardThing,
  waitingGifSize,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import { COMPOSER_CARD_WORDS } from "@repo/validation";
import { useGifPlayback } from "@/lib/chat/gif-animation";
import {
  color,
  composerAnatomy as anatomy,
  opacity,
  radius,
  space,
} from "../theme";
import { pressTag } from "../ui/press-name";
import { LandingRing, useCardLanding } from "./card-landing";
import { PictureRemove } from "./composer-uploads";
import { GifBadge } from "./message-files";

/**
 * The GIF waiting inside the composer's box until Send (#8565; Paul,
 * 2026-12-21), web's `WaitingGif` on the phone. It waits as a photo does:
 * the picture itself at its own shape, starting where a photo's tile starts, with the
 * same remove on its corner, and nothing drawn round it. A tap on it picks
 * another in its place. With Play GIFs automatically off it holds its first
 * frame under the "GIF" mark, as a sent one does.
 */
export function WaitingGif({
  card,
  picture,
  popKey,
  sending,
  onLand,
  onChange,
  onRemove,
}: {
  card: ComposerCard;
  picture: NonNullable<ComposerCard["face"]["picture"]>;
  /** Changes with each new GIF: it pops again. */
  popKey: string;
  /** On its way with Send: dimmed in place. */
  sending: boolean;
  /** Runs once as it lands: the words field takes the focus. */
  onLand?: () => void;
  onChange: () => void;
  onRemove: () => void;
}) {
  const { pop, glow } = useCardLanding(card, popKey, onLand);
  const { still, playing, image } = useGifPlayback();
  return (
    <View testID="composer-gif" style={styles.row}>
      <Animated.View style={[sending && styles.sending, pop]}>
        <LandingRing glow={glow} corner="tile" />
        <Pressable
          {...pressTag("composer-gif: change")}
          accessibilityRole="button"
          accessibilityLabel={composerCardEditLabel(card)}
          accessibilityValue={
            picture.title ? { text: picture.title } : undefined
          }
          disabled={sending}
          onPress={onChange}
          style={[styles.tile, waitingGifSize(picture, anatomy.gif)]}
        >
          <Image
            ref={image}
            source={{ uri: picture.url }}
            style={styles.picture}
            contentFit="cover"
            cachePolicy="disk"
            recyclingKey={picture.url}
            autoplay={playing}
            accessible={false}
          />
          {still ? <GifBadge testID="composer-gif-still" /> : null}
        </Pressable>
        <PictureRemove
          label={COMPOSER_CARD_WORDS.remove(composerCardThing(card))}
          track="composer-gif: remove"
          disabled={sending}
          onPress={onRemove}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The room a photo's row leaves (`ComposerUploads`): the corner's remove
  // stands half outside the picture, which starts level with the words.
  row: {
    flexDirection: "row",
    paddingTop: space[1.5],
    paddingRight: space[1.5],
    paddingLeft: anatomy.fieldStart - anatomy.inset,
  },
  sending: { opacity: opacity.inFlight },
  tile: {
    borderRadius: radius.tile,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.lineStrong,
    backgroundColor: color.fillActive,
    overflow: "hidden",
  },
  picture: { width: "100%", height: "100%" },
});
