import { WaitingGif } from "@repo/ui/phone/waiting-picture";
import { Image } from "expo-image";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { useGifPlayback } from "@/lib/chat/gif-animation";

/**
 * The GIF waiting in the box until Send (`WaitingGif`). With Play GIFs
 * automatically off it holds its first frame, as a sent one does.
 */
export function ComposerGif(
  waiting: Omit<ComponentProps<typeof WaitingGif>, "still" | "children">,
) {
  const { still, playing, image } = useGifPlayback();
  return (
    <View testID="composer-gif">
      <WaitingGif {...waiting} still={still}>
        <Image
          ref={image}
          source={{ uri: waiting.picture.url }}
          style={styles.picture}
          contentFit="cover"
          cachePolicy="disk"
          recyclingKey={waiting.picture.url}
          autoplay={playing}
          accessible={false}
        />
      </WaitingGif>
    </View>
  );
}

const styles = StyleSheet.create({
  picture: { width: "100%", height: "100%" },
});
