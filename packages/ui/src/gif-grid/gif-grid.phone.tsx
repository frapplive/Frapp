import { GIF_PICKER_WORDS } from "@repo/validation";
import { Image } from "expo-image";
import { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { gifGridLook } from "./gif-grid.look";
import {
  GIF_PLACES,
  type GifChoice,
  type GifGridProps,
  gifTileTall,
  gifTwoColumns,
} from "./gif-grid.model";

export { gifTileWidth } from "./gif-grid.model";

const ui = phoneLook(gifGridLook);

/**
 * The GIFs there are to pick from. One tap sends, with no preview. A phone has
 * no hover, so a press and hold stars or unstars one, and the star shows on a
 * starred one only.
 */
export function GifGrid<Gif extends GifChoice>({
  gifs,
  width,
  waiting = false,
  ...tile
}: GifGridProps<Gif> & {
  /** One tile's, which its height follows (`gifTileWidth`). */
  width: number;
}) {
  const columns = useMemo(() => gifTwoColumns(gifs, width), [gifs, width]);
  return (
    <View {...ui("grid", { now: waiting ? "waiting" : undefined })}>
      {columns.map((column, index) => (
        <View key={index} {...ui("column")}>
          {column.map((gif) => (
            <GifTile key={gif.id} gif={gif} width={width} {...tile} />
          ))}
        </View>
      ))}
    </View>
  );
}

function GifTile<Gif extends GifChoice>({
  gif,
  width,
  autoplay,
  isStarred,
  onStar,
  onPick,
}: Omit<GifGridProps<Gif>, "gifs" | "waiting"> & { gif: Gif; width: number }) {
  const starred = isStarred(gif.id);
  const star = ui("star", { star: "kept" });
  const at = (pressed: boolean) =>
    ui("tile", { press: pressed ? "tile" : undefined });
  return (
    <Pressable
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={GIF_PICKER_WORDS.send(gif.title)}
      accessibilityState={{ selected: starred }}
      accessibilityActions={[
        {
          name: "star",
          label: starred ? GIF_PICKER_WORDS.unstar : GIF_PICKER_WORDS.star,
        },
      ]}
      onAccessibilityAction={() => onStar(gif)}
      onPress={() => onPick(gif)}
      onLongPress={() => onStar(gif)}
      style={({ pressed }) => [
        at(pressed).style,
        { height: gifTileTall(gif, width) },
      ]}
    >
      <Image
        source={{ uri: gif.preview.url }}
        style={styles.picture}
        contentFit="cover"
        autoplay={autoplay}
        accessible={false}
      />
      {starred ? (
        <View {...star}>
          <Symbol name="starred" size="small" tint={colorsOf(star).color} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** What holds their place while they load. */
export const GifPlaces = () => (
  <View
    {...ui("grid")}
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
  >
    {GIF_PLACES.map((column, index) => (
      <View key={index} {...ui("column")}>
        {column.map((place, row) => (
          <View key={row} {...ui("tile", { place })} />
        ))}
      </View>
    ))}
  </View>
);

const styles = StyleSheet.create({
  picture: { width: "100%", height: "100%" },
});
