import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { color, radius, size, space, text } from "../../theme";
import { ActionBar } from "../../ui/action-bar";
import { Face } from "../../ui/face";
import { Header } from "../../ui/header";
import { IconButton } from "../../ui/button";
import { Group, Row } from "../../ui/row";
import { Screen } from "../../ui/screen";
import { Symbol } from "../../ui/symbol";

/**
 * Photos on the phone (proposed, #7423): a row on the chapter's page, as
 * the inventory proposes, beside Directory, Resources and Recruitment. The
 * same albums as web's (`apps/web/frapp/gallery/sheet/photos.tsx`), two to
 * a line; an album is every photo three to a line, with Add photos in the
 * floating bar. The grey tiles stand in for photos.
 */
const ALBUMS = [
  { name: "Formal 2026", meta: "84 photos" },
  { name: "Philanthropy 5K", meta: "37 photos" },
  { name: "Bid Day Fall 2026", meta: "122 photos" },
  { name: "Brotherhood retreat at Lake Arrowhead", meta: "51 photos" },
  { name: "Homecoming", meta: "19 photos" },
  { name: "Composite 2026", meta: "64 photos" },
] as const;

function Tile({ label }: { label: string }) {
  return (
    <View accessibilityRole="image" accessibilityLabel={label} style={styles.tile}>
      <Symbol name="photo" tint={color.textFaint} />
    </View>
  );
}

/** The chapter's page with Photos among its places. */
export function ChapterPageSheet() {
  const router = useRouter();
  const places = [
    ["Directory", "people"],
    ["Resources", "folder"],
    ["Recruitment", "invite"],
    ["Photos", "photo"],
  ] as const;
  return (
    <Screen header={<Header lead="back" backTo="Chat" onLead={() => router.back()} thing="Northfield" />}>
      <View style={styles.head}>
        <Face name="Northfield" shape="thing" size="large" />
        <Text accessibilityRole="header" style={styles.name}>Northfield</Text>
      </View>
      <View style={styles.groups}>
        <Group>
          {places.map(([title, symbol]) => (
            <Row
              key={title}
              size="base"
              lead={<Symbol name={symbol} tint={color.textMuted} />}
              title={title}
              trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
              onOpen={() => {}}
            />
          ))}
        </Group>
        <Group>
          <Row
            size="base"
            lead={<Symbol name="settings" tint={color.textMuted} />}
            title="Chapter settings"
            trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
            onOpen={() => {}}
          />
        </Group>
      </View>
    </Screen>
  );
}

export function PhotosSheet() {
  const router = useRouter();
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo="Northfield"
          onLead={() => router.back()}
          title="Photos"
          action={<IconButton symbol="plus" label="New album" surface="glass" onPress={() => {}} />}
        />
      }
    >
      <View style={styles.albums}>
        {ALBUMS.map((album) => (
          <View key={album.name} style={styles.album}>
            <Tile label={`${album.name}, cover photo`} />
            <Text numberOfLines={1} style={styles.albumName}>{album.name}</Text>
            <Text numberOfLines={1} style={styles.albumMeta}>{album.meta}</Text>
          </View>
        ))}
      </View>
    </Screen>
  );
}

export function AlbumSheet() {
  const router = useRouter();
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo="Photos"
          onLead={() => router.back()}
          title="Formal 2026"
          more={[
            { label: "Rename album", icon: "edit", onSelect: () => {} },
            { label: "Change cover", icon: "photo", onSelect: () => {} },
            { label: "Save all photos", icon: "save", onSelect: () => {} },
            "separator",
            { label: "Delete album", icon: "delete", onSelect: () => {}, danger: true },
          ]}
        />
      }
      bar={<ActionBar summary={{ title: "84 photos" }} main={{ label: "Add photos", symbol: "plus", onPress: () => {} }} />}
    >
      <View style={styles.photos}>
        {Array.from({ length: 21 }, (_, index) => (
          <View key={index} style={styles.photo}>
            <Tile label={`Photo ${index + 1}`} />
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: {
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingTop: space[2],
    paddingBottom: space[6],
  },
  name: { ...text("display"), color: color.text, textAlign: "center" },
  groups: { gap: space[4] },
  tile: {
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.group,
    backgroundColor: color.fillActive,
  },
  albums: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: space[4],
    columnGap: space[3],
    paddingHorizontal: size.screenInset,
  },
  album: { flexBasis: "47%", flexGrow: 1, gap: space[1] },
  albumName: { ...text("body", "semibold"), color: color.text, marginTop: space[1] },
  albumMeta: { ...text("meta"), color: color.textMuted },
  photos: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[1],
    paddingHorizontal: size.screenInset,
  },
  photo: { flexBasis: "32%", flexGrow: 1 },
});
