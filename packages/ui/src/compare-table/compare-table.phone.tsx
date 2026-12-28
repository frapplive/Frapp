import { color, scrollbar, size, space } from "@repo/theme/phone";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Face } from "../face/face.phone";
import { phoneLook } from "../look/phone";
import { compareTableLook } from "./compare-table.look";
import {
  compareCellDrawn,
  type CompareCell,
  type CompareTableProps,
} from "./compare-table.model";

const ui = phoneLook(compareTableLook);

/**
 * Two records that may be one person, side by side: what each holds, with
 * what merging drops crossed out.
 */
export function CompareTable({
  heads,
  rows,
  words,
  faceOf,
}: CompareTableProps) {
  return (
    <>
      <View style={[styles.row, styles.heads]}>
        <View style={styles.label} />
        {heads.map((head, at) => (
          <Head key={at} {...head} />
        ))}
      </View>
      {/* The rows scroll under the two names, which say whose is whose. */}
      <ScrollView
        testID="compare-rows"
        style={styles.rows}
        indicatorStyle={scrollbar.indicatorOnPhone}
      >
        {rows.map((row) => {
          const label = ui("label");
          return (
            <View key={row.key} style={[styles.row, styles.ruled]}>
              <Text {...label} style={[label.style, styles.label]}>
                {row.label}
              </Text>
              {row.cells.map((cell, at) => (
                <Cell key={at} cell={cell} words={words} faceOf={faceOf} />
              ))}
            </View>
          );
        })}
      </ScrollView>
    </>
  );
}

/** One person at the head of their column: the face, the name, since when. */
function Head({ name, line }: CompareTableProps["heads"][number]) {
  return (
    <View style={styles.head}>
      <Face size="medium" name={name} />
      <Text {...ui("name")} numberOfLines={2}>
        {name}
      </Text>
      <Text {...ui("line")}>{line}</Text>
    </View>
  );
}

function Cell({
  cell,
  words,
  faceOf,
}: { cell: CompareCell } & Pick<CompareTableProps, "words" | "faceOf">) {
  const { text, member, more } = cell;
  const { value, pieces, dropped } = compareCellDrawn(cell);
  return (
    <View style={styles.cell}>
      {member ? <Face size="small" {...faceOf(member)} /> : null}
      <View style={styles.words}>
        <Text
          {...ui("value", { value })}
          accessibilityLabel={dropped ? `${text}, ${words.notKept}` : undefined}
          numberOfLines={3}
        >
          {text === null ? words.none : pieces.join("\u200b")}
        </Text>
        {more ? <Text {...ui("line")}>{words.moreNotes(more)}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[2.5],
  },
  heads: { alignItems: "flex-start", paddingTop: 0 },
  rows: { flexGrow: 0, flexShrink: 1 },
  ruled: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  label: { width: size.timeColumn },
  head: { flex: 1, minWidth: 0, gap: space[1] },
  cell: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
  },
  words: { flex: 1, minWidth: 0 },
});
