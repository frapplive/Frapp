import { StyleSheet, Text, View } from "react-native";
import {
  useMemberDisplayNames,
  type AlbumPhoto,
  type CoverFocus,
  type PhotoAlbum,
} from "@repo/hooks";
import { albumFaces, albumWhen } from "@repo/hooks/album-look";
import { albumLockWord, albumPeopleLabel, moreLabel } from "@repo/validation";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { AboutMark } from "../ui/about-mark";
import { emojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { HeaderMenu } from "../ui/header-menu";
import type { MenuEntry } from "../ui/menu";
import { Poster } from "../ui/poster";
import { CoverDrag } from "./cover-drag";
import { AlbumImage } from "./photo-square";

/** Faces of who added the photos, before "+32". */
const FACES_SHOWN = 4;

/** The next cover, while it is dragged into place. */
export type CoverInHand = { photo: AlbumPhoto; focus: CoverFocus };

/** The lock beside an album only a locked channel's people see. */
export function AlbumLock({ album }: { album: PhotoAlbum }) {
  if (!album.limited_to) return null;
  return (
    <AboutMark
      mark="lock"
      beside="title"
      word={albumLockWord(album.limited_to.name)}
    />
  );
}

/**
 * The top of an album (Paul, 2026-12-25, "Poster"): its cover across the
 * screen, as your photo is on your Profile, with the album's name, when it
 * was and who added its photos on its foot. While a new cover is dragged
 * into place it is drawn here, and the name steps back.
 */
export function AlbumPoster({
  album,
  more,
  inHand,
  onMoved,
}: {
  album: PhotoAlbum;
  more: readonly MenuEntry[];
  inHand: CoverInHand | null;
  onMoved: (focus: CoverFocus) => void;
}) {
  const when = albumWhen(album);
  return (
    <Poster
      over={
        <View
          pointerEvents={inHand ? "none" : "box-none"}
          style={[styles.words, inHand && styles.back]}
        >
          <View pointerEvents="box-none" style={styles.nameRow}>
            <Text
              accessibilityRole="header"
              accessibilityLabel={album.title}
              numberOfLines={2}
              style={styles.name}
            >
              {emojiText(album.title, "pageName")}
            </Text>
            <AlbumLock album={album} />
            <View style={styles.apart} />
            {inHand ? null : (
              <View style={styles.more}>
                <HeaderMenu label={moreLabel(album.title)} entries={more} />
              </View>
            )}
          </View>
          <View pointerEvents="none" style={styles.factRow}>
            <Text numberOfLines={1} style={styles.when}>
              {when}
            </Text>
            {inHand ? null : <People album={album} />}
          </View>
        </View>
      }
    >
      {inHand ? (
        <CoverDrag
          key={inHand.photo.id}
          photo={inHand.photo}
          focus={inHand.focus}
          onMoved={onMoved}
        />
      ) : album.cover ? (
        <AlbumImage
          image={album.cover}
          cacheId={album.cover_photo_id ?? album.id}
          focus={album.cover_focus}
          full
        />
      ) : null}
    </Poster>
  );
}

/** Who added the photos: the few who added the most, and how many more. */
function People({ album }: { album: PhotoAlbum }) {
  const names = useMemberDisplayNames();
  const { ids, more } = albumFaces(album.contributors, FACES_SHOWN);
  if (ids.length === 0) return null;
  return (
    <View
      accessible
      accessibilityLabel={albumPeopleLabel(album.contributors.count)}
      style={styles.people}
    >
      <View style={styles.faces}>
        {ids.map((id) => (
          <View key={id} style={styles.ring}>
            <Face
              size="small"
              name={names.nameFor(id)}
              src={names.avatarFor(id)}
              tint={names.avatarTintFor(id)}
            />
          </View>
        ))}
      </View>
      {more > 0 ? <Text style={styles.when}>{`+${more}`}</Text> : null}
    </View>
  );
}

/** The ring round a face, in the ground it stands on. */
const RING = space[0.5];
/** How far a face goes under the next: its initials stay whole. */
const OVERLAP = space[1];

const styles = StyleSheet.create({
  words: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: size.screenInset,
  },
  back: { opacity: opacity.framedName },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    minHeight: size.touch,
  },
  name: { ...text("pageName"), color: color.text, flexShrink: 1 },
  apart: { flexGrow: 1 },
  // A bare symbol's own edge is the screen's, not its touch area's.
  more: { marginRight: -space[2.5] },
  factRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
    minHeight: size.touch,
  },
  when: { ...text("label"), color: color.textMuted, flexShrink: 1 },
  people: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  faces: { flexDirection: "row", marginLeft: -RING, paddingRight: OVERLAP },
  ring: {
    borderWidth: RING,
    borderRadius: radius.full,
    borderColor: color.ground,
    marginRight: -OVERLAP,
  },
});
