import { coverShade } from "@repo/theme/phone";
import { photoCountLabel } from "@repo/validation";
import { StyleSheet, Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { LongPress, type MenuEntry } from "../menu/menu.phone";
import { PhotoFade } from "../photo-fade/photo-fade.phone";
import { Symbol } from "../symbol/symbol.phone";
import { albumTileLook } from "./album-tile.look";
import {
  ALBUM_TILE_TRACK,
  albumSpoken,
  albumTilePicks,
  type AlbumTileProps,
} from "./album-tile.model";

const ui = phoneLook(albumTileLook);
const by = "touch";
const frame = ui("frame");
const empty = ui("empty");
const lock = ui("lock");

/** One album, by its cover. A press opens it, and a long press its menu. */
export function AlbumTile({
  entries,
  onPress,
  onPressIn,
  ...album
}: AlbumTileProps & {
  entries: readonly MenuEntry[];
  onPress: () => void;
  /** A finger has landed on it. */
  onPressIn?: () => void;
}) {
  const { title, photos, limitedTo, lead, cover } = album;
  return (
    <LongPress
      entries={entries}
      track={ALBUM_TILE_TRACK}
      label={albumSpoken(album)}
      testID={frame.testID}
      style={[frame.style, lead ? styles.lead : styles.half]}
      onPress={onPress}
      onPressIn={onPressIn}
    >
      {cover ? (
        <>
          {cover}
          <PhotoFade stops={coverShade.tile} />
        </>
      ) : (
        <View {...empty}>
          <Symbol name="photo" size="large" tint={colorsOf(empty).color} />
        </View>
      )}
      <View {...ui("words", { by })}>
        <View {...ui("name")}>
          <Text
            {...ui("title", albumTilePicks({ lead }))}
            numberOfLines={lead ? 2 : 1}
          >
            {emojiText(title, lead ? "heading" : "title")}
          </Text>
          {limitedTo ? (
            <View {...lock}>
              <Symbol name="lock" size="small" tint={colorsOf(lock).color} />
            </View>
          ) : null}
        </View>
        <Text {...ui("count")} numberOfLines={1}>
          {photoCountLabel(photos)}
        </Text>
      </View>
    </LongPress>
  );
}

/** An album's place while Photos loads. */
export const AlbumTileBar = ({ lead }: Pick<AlbumTileProps, "lead">) => (
  <View
    testID={frame.testID}
    style={[frame.style, lead ? styles.lead : styles.half]}
  />
);

/** A cover's shape: the newest across the page, the rest upright, two a line. */
const LEAD_RATIO = 17 / 12;
const HALF_RATIO = 4 / 5;

const styles = StyleSheet.create({
  lead: { aspectRatio: LEAD_RATIO },
  half: { flex: 1, aspectRatio: HALF_RATIO },
});
