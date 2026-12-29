import { Children, type ReactNode } from "react";
import { size, space } from "@repo/theme/phone";
import { StyleSheet, Text, View } from "react-native";
import { CardPress } from "../card-press/card-press.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { wide } from "../look/share";
import { Symbol } from "../symbol/symbol.phone";
import { chapterTileLook } from "./chapter-tile.look";
import { chapterTileDrawn, type ChapterTileProps } from "./chapter-tile.model";

const ui = phoneLook(chapterTileLook);

const A_LINE = 3;

/** Chapters as tiles, three to a line, at the screen's own inset. */
export function ChapterTiles({ children }: { children: ReactNode }) {
  const tiles = Children.toArray(children);
  const lines = Array.from({ length: Math.ceil(tiles.length / A_LINE) });
  return (
    <View style={styles.tiles}>
      {lines.map((_, line) => (
        <View key={line} style={styles.line}>
          {Array.from({ length: A_LINE }, (__, at) => (
            <View key={at} style={styles.tile}>
              {tiles[line * A_LINE + at]}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** One chapter: a press opens who came, for someone who may read the names. */
export function ChapterTile({
  onOpen,
  ...props
}: ChapterTileProps & { onOpen?: () => void }) {
  const { chapter, count, current, track } = props;
  const { letters, stub, near, light, full, fills, picks, spoken } =
    chapterTileDrawn(props);
  const cut = ui("cut");
  const top = ui("top");
  const name = ui("letters", picks);
  const drawn = (
    <View {...ui("frame")}>
      <View
        {...cut}
        style={[
          cut.style,
          { backgroundColor: near, experimental_backgroundImage: light },
        ]}
      >
        <View
          {...top}
          style={[top.style, full ? { backgroundColor: stub } : null]}
        >
          <Text
            {...name}
            style={[name.style, full ? null : { color: stub }]}
            numberOfLines={1}
          >
            {letters}
          </Text>
          {full ? (
            <View {...ui("done", picks)}>
              <Symbol
                name="done"
                size="small"
                tint={colorsOf(ui("done", picks)).color}
              />
            </View>
          ) : null}
        </View>
        <View {...ui("rest")}>
          <Text {...ui("name")}>{chapter.name}</Text>
          <Text {...ui("count")}>{count}</Text>
        </View>
        {fills === null ? null : (
          <View {...ui("track")}>
            <View
              {...ui("fill")}
              style={[
                ui("fill").style,
                { width: wide(fills), backgroundColor: stub },
              ]}
            />
          </View>
        )}
      </View>
    </View>
  );
  return onOpen && track ? (
    <CardPress
      fills
      track={track}
      label={spoken}
      ring={current ? "current" : undefined}
      onPress={onOpen}
    >
      {drawn}
    </CardPress>
  ) : (
    <View accessible accessibilityLabel={spoken} style={styles.read}>
      {drawn}
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { gap: space[2.5], paddingHorizontal: size.screenInset },
  line: { flexDirection: "row", gap: space[2.5] },
  tile: { flex: 1 },
  read: { flexGrow: 1 },
});
