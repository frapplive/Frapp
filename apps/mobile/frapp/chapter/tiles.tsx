import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import { type useChapterTiles } from "@repo/hooks/chapter-tiles";
import { type useCouncilTiles } from "@repo/hooks/council-tiles";
import { useWarmPlace } from "@repo/hooks/place-reads";
import type { PictureName } from "@repo/theme/pictures";
import { Picture } from "@repo/ui/phone/drawing";
import {
  EMPTY_PLACES,
  type EmptyPlaceName,
  type ShellPlace,
} from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { color, elevation, radius, size, space, text } from "@repo/theme/phone";
import { AlbumImage } from "../photos/album-image";
import { PhotoSquare } from "@repo/ui/phone/photo-square";
import type { ChapterDoor } from "../shell/chapter-doors";
import { emojiText } from "@repo/ui/phone/emoji";
import { EmptyArt } from "@repo/ui/phone/empty-art";
import { Face } from "@repo/ui/phone/face";
import { MarkRow } from "@repo/ui/phone/mark-row";
import { pressTag } from "@repo/ui/phone/press-name";

type Tiles = ReturnType<typeof useChapterTiles>;
type CouncilTiles = ReturnType<typeof useCouncilTiles>;
type Shape = "wide" | "short" | "square";

/** Each place's own empty scene, where it has nothing yet. */
const EMPTY: Partial<Record<ShellPlace, EmptyPlaceName>> = {
  directory: "directory",
  resources: "documents",
  photos: "photos",
  recruitment: "recruitment",
};

/** As many marks as a wide tile has room for, and faces a square one. */
const MARKS = 7;
const SQUARE_FACES = 4;

/**
 * The chapter's places, each a tile that says and shows what is in it now:
 * who is in the Directory, the newest thing in Resources, the newest album,
 * and who to follow up with. A place with nothing in it shows its own empty
 * scene. What each says is `useChapterTiles`, from the read its place makes,
 * and a council's own two are `useCouncilTiles`.
 */
export function ChapterTiles({
  doors,
  tiles,
  council,
  onOpenPath,
}: {
  doors: readonly ChapterDoor[];
  tiles: Tiles;
  /** In a council, its own. */
  council?: CouncilTiles;
  onOpenPath: (path: string) => void;
}) {
  const warm = useWarmPlace();
  // Two empty squares stand side by side, so all of a new chapter's do.
  const fresh = tiles.directory.empty;
  return (
    <View style={styles.tiles}>
      {doors.map((door) => {
        const { place } = door;
        return (
          <Tile
            key={door.key}
            door={door}
            onOpen={() => onOpenPath(door.path)}
            // The place starts loading as the finger lands (#7607).
            onPressIn={place ? () => warm(place) : undefined}
            {...drawnAs(door, tiles, fresh, council)}
          />
        );
      })}
    </View>
  );
}

type Drawn = {
  shape: Shape;
  line?: string;
  count?: number;
  empty?: EmptyPlaceName;
  children?: ReactNode;
};

/** What a door's tile is drawn with. */
function drawnAs(
  door: ChapterDoor,
  tiles: Tiles,
  fresh: boolean,
  council?: CouncilTiles,
): Drawn {
  const { place } = door;
  if (!place) {
    if (door.key === "council-recruitment") {
      return {
        shape: "square",
        line: council?.recruitment.line,
        children: <TilePicture name="nameTag" />,
      };
    }
    const { line, chapters = [], empty } = council?.chapters ?? {};
    return empty
      ? { shape: "wide", line: EMPTY_PLACES.chapters.line, empty: "chapters" }
      : {
          shape: "wide",
          line,
          children: <MarkRow chapters={chapters} shown={MARKS} size="wide" />,
        };
  }
  const { line, empty } = tiles[place as keyof Tiles];
  const scene = empty ? EMPTY[place] : undefined;
  if (scene)
    return { shape: "square", line: EMPTY_PLACES[scene].line, empty: scene };
  switch (place) {
    case "directory":
      if (council)
        return {
          shape: "square",
          line,
          children: (
            <View style={styles.picture}>
              <Faces faces={tiles.directory.faces.slice(0, SQUARE_FACES)} />
            </View>
          ),
        };
      return {
        shape: "wide",
        line,
        children: <Faces faces={tiles.directory.faces} />,
      };
    case "resources":
      return { shape: "square", line, children: <TilePicture name="papers" /> };
    case "photos":
      return {
        shape: "square",
        line,
        children: <Prints prints={tiles.photos.prints} />,
      };
    default:
      return {
        shape: fresh ? "square" : "short",
        line,
        count: tiles.recruitment.toFollowUp,
      };
  }
}

function Tile({
  door,
  shape,
  line,
  count = 0,
  empty,
  onOpen,
  onPressIn,
  children,
}: Drawn & {
  door: ChapterDoor;
  onOpen: () => void;
  onPressIn?: () => void;
}) {
  const wide = shape !== "square";
  const words = (
    <View style={count > 0 && styles.besideCount}>
      <Text style={styles.name}>{door.label}</Text>
      {line ? (
        <Text style={styles.line} numberOfLines={empty ? 2 : 1}>
          {emojiText(line, "label")}
        </Text>
      ) : null}
    </View>
  );
  return (
    <Pressable
      {...pressTag(`Chapter tile: ${door.key}`)}
      accessibilityRole="button"
      accessibilityLabel={[door.label, line].filter(Boolean).join(", ")}
      onPress={onOpen}
      onPressIn={onPressIn}
      style={({ pressed }) => [
        styles.tile,
        wide ? styles.wide : styles.square,
        { minHeight: HEIGHT[empty ? "empty" : shape] },
        shape === "short" && styles.short,
        pressed && styles.pressed,
      ]}
    >
      {wide ? words : null}
      {empty ? (
        <View pointerEvents="none" style={styles.scene}>
          <EmptyArt
            name={EMPTY_PLACES[empty].art}
            plus={false}
            width={size.tile}
          />
        </View>
      ) : (
        children
      )}
      {wide ? null : words}
      {count > 0 ? (
        <View style={styles.count}>
          <Text style={styles.countText}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** The first few of the chapter, the ones with a photo in front. */
function Faces({ faces }: { faces: Tiles["directory"]["faces"] }) {
  const { avatarTintFor } = useMemberDisplayNames();
  return (
    <View
      style={styles.faces}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {faces.map((face) => (
        <View key={face.user_id} style={styles.ring}>
          <Face
            size="large"
            name={face.display_name}
            src={face.avatar_url}
            tint={avatarTintFor(face.user_id)}
          />
        </View>
      ))}
    </View>
  );
}

function TilePicture({ name }: { name: PictureName }) {
  return (
    <View pointerEvents="none" style={styles.picture}>
      <Picture name={name} style={styles.drawn} />
    </View>
  );
}

/** The newest albums' covers, as two prints; a camera where none has one. */
function Prints({ prints }: { prints: Tiles["photos"]["prints"] }) {
  if (prints.length === 0) return <TilePicture name="camera" />;
  return (
    <View pointerEvents="none" style={styles.prints}>
      {prints.map(({ id, cover }, at) => (
        <View
          key={id}
          collapsable={false}
          style={[styles.print, at === 0 ? styles.under : styles.over]}
        >
          <PhotoSquare
            small
            picture={cover ? <AlbumImage image={cover} cacheId={id} /> : null}
          />
        </View>
      ))}
    </View>
  );
}

const HEIGHT = {
  wide: size.tileWide,
  short: size.tileShort,
  square: size.tile,
  empty: size.tileEmpty,
} as const;

/** The ring round a face, as wide as the space it stands out by. */
const RING = 3;

const styles = StyleSheet.create({
  tiles: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[3],
    paddingHorizontal: size.screenInset,
  },
  tile: {
    padding: space[3.5],
    gap: space[1],
    borderRadius: radius.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.raised,
    overflow: "hidden",
  },
  // As wide as the page, and half of it less the gap between two.
  wide: { width: "100%", justifyContent: "space-between" },
  square: { flexGrow: 1, flexBasis: "45%", justifyContent: "flex-end" },
  short: { justifyContent: "center" },
  pressed: { backgroundColor: color.fillHover },
  name: { ...text("title", "semibold"), color: color.text },
  line: { ...text("label"), color: color.textMuted },
  besideCount: { paddingRight: size.count + space[2] },
  count: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: space[3.5],
    justifyContent: "center",
  },
  countText: {
    ...text("meta", "bold"),
    minWidth: size.count,
    paddingHorizontal: space[1.5],
    lineHeight: size.count,
    borderRadius: radius.full,
    overflow: "hidden",
    textAlign: "center",
    color: color.onMainButton,
    backgroundColor: color.mainButton,
  },
  faces: { flexDirection: "row", marginLeft: -RING },
  ring: {
    borderWidth: RING,
    borderRadius: radius.full,
    borderColor: color.raised,
    marginRight: -space[2.5],
  },
  picture: { flex: 1, alignItems: "center", justifyContent: "center" },
  drawn: { width: size.pagePicture, height: size.pagePicture },
  scene: { flex: 1, alignItems: "center", justifyContent: "center" },
  prints: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  print: {
    width: "48%",
    padding: space[1],
    paddingBottom: space[3],
    borderRadius: radius.mark,
    backgroundColor: paper.print,
    ...elevation("paper"),
  },
  under: { transform: [{ rotate: "-8deg" }] },
  over: { transform: [{ rotate: "6deg" }], marginLeft: -space[2] },
});
