import { StyleSheet, Text, View } from "react-native";
import type { PhotoAlbumSummary } from "@repo/hooks";
import { albumLockWord, photoCountLabel } from "@repo/validation";
import {
  color,
  coverShade,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { emojiText } from "../ui/emoji";
import { LongPress, type MenuEntry } from "../ui/menu";
import { PhotoFade } from "../ui/photo-fade";
import { Symbol } from "../ui/symbol";
import { AlbumImage } from "./photo-square";

/**
 * One album on Photos: its cover, as tall as its line, with its name, its
 * lock when only a locked channel's people see it, and how many photos it
 * has on the cover's foot. The newest is `lead`, across the page. A press
 * opens it, and a long press its menu.
 */
export function AlbumTile({
  album,
  lead = false,
  entries,
  onOpen,
  onPressIn,
}: {
  album: PhotoAlbumSummary;
  lead?: boolean;
  entries: readonly MenuEntry[];
  onOpen: () => void;
  onPressIn: () => void;
}) {
  const count = photoCountLabel(album.photo_count);
  const { cover, limited_to: limited } = album;
  return (
    <LongPress
      entries={entries}
      onPress={onOpen}
      onPressIn={onPressIn}
      label={[album.title, count, limited && albumLockWord(limited.name)]
        .filter(Boolean)
        .join(", ")}
      head={<Text style={styles.head}>{album.title}</Text>}
      style={[styles.tile, lead ? styles.lead : styles.half]}
    >
      {cover ? (
        <>
          <AlbumImage
            image={cover}
            cacheId={album.cover_photo_id ?? `cover:${album.id}`}
            focus={album.cover_focus}
          />
          <PhotoFade stops={coverShade.tile} />
        </>
      ) : (
        <View style={styles.none}>
          <Symbol name="photo" size="large" tint={color.textFaint} />
        </View>
      )}
      <View style={styles.words}>
        <View style={styles.name}>
          <Text
            numberOfLines={lead ? 2 : 1}
            style={[styles.title, lead && styles.titleLead]}
          >
            {emojiText(album.title, lead ? "heading" : "title")}
          </Text>
          {limited ? (
            <Symbol name="lock" size="small" tint={color.textOnPhoto} />
          ) : null}
        </View>
        <Text numberOfLines={1} style={styles.count}>
          {count}
        </Text>
      </View>
    </LongPress>
  );
}

/** An album's place while Photos loads. */
export function AlbumTileSkeleton({ lead = false }: { lead?: boolean }) {
  return <View style={[styles.tile, lead ? styles.lead : styles.half]} />;
}

/** A cover's shape: the newest across the page, the rest upright, two to a line. */
const LEAD_RATIO = 17 / 12;
const HALF_RATIO = 4 / 5;

const styles = StyleSheet.create({
  tile: {
    overflow: "hidden",
    justifyContent: "flex-end",
    borderRadius: radius.group,
    backgroundColor: color.fillActive,
  },
  lead: { aspectRatio: LEAD_RATIO },
  half: { flex: 1, minWidth: 0, aspectRatio: HALF_RATIO },
  none: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  words: {
    paddingHorizontal: size.screenInset,
    paddingBottom: space[3],
  },
  name: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  title: { ...text("title", "semibold"), color: color.text, flexShrink: 1 },
  titleLead: text("heading"),
  count: { ...text("meta"), color: color.textOnPhoto },
  head: { ...text("body", "semibold"), color: color.text },
});
