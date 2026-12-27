import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import type { RushCompareCell } from "@repo/hooks/rush-duplicate";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import { color, scrollbar, size, space, text } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";

/**
 * Two records that may be one person, side by side: what each holds, with
 * what merging drops crossed out, web's `compare-table.tsx` on the phone. A
 * chapter's Compare (`duplicate.tsx`) and a council's
 * (`council/recruitment-sheets.tsx`) draw it.
 */
export function CompareTable({
  heads,
  rows,
}: {
  heads: readonly { name: string; line: string }[];
  rows: readonly {
    key: string;
    label: string;
    cells: readonly RushCompareCell[];
  }[];
}) {
  return (
    <>
      <View style={[styles.row, styles.heads]}>
        <View style={styles.label} />
        {heads.map((head, index) => (
          <Head key={index} {...head} />
        ))}
      </View>
      {/* The rows scroll under the two names, which say whose is whose. */}
      <ScrollView
        testID="compare-rows"
        style={styles.rows}
        indicatorStyle={scrollbar.indicatorOnPhone}
      >
        {rows.map((row) => (
          <View key={row.key} style={[styles.row, styles.ruled]}>
            <Text style={[styles.label, styles.labelWords]}>{row.label}</Text>
            {row.cells.map((cell, index) => (
              <Cell key={index} cell={cell} />
            ))}
          </View>
        ))}
      </ScrollView>
    </>
  );
}

/** One person at the head of their column: the face, the name, since when. */
function Head({ name, line }: { name: string; line: string }) {
  return (
    <View style={styles.head}>
      <Face size="medium" name={name} />
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
      <Text style={styles.since}>{line}</Text>
    </View>
  );
}

function Cell({ cell }: { cell: RushCompareCell }) {
  const faces = useMemberDisplayNames();
  const { text: words, member } = cell;
  return (
    <View style={styles.cell}>
      {member ? (
        <Face
          size="small"
          name={member.name}
          src={faces.avatarFor(member.id)}
          tint={faces.avatarTintFor(member.id)}
        />
      ) : null}
      <View style={styles.cellWords}>
        <Text
          style={[
            styles.value,
            words === null && styles.none,
            !cell.kept && styles.dropped,
          ]}
          accessibilityLabel={
            cell.kept ? undefined : `${words}, ${WORDS.notKept}`
          }
          numberOfLines={3}
        >
          {/* May wrap after an @, so a narrow column never splits a word. */}
          {words?.replaceAll("@", "@\u200b") ?? WORDS.none}
        </Text>
        {cell.more ? (
          <Text style={styles.since}>{WORDS.moreNotes(cell.more)}</Text>
        ) : null}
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
  labelWords: { ...text("meta"), color: color.textMuted },
  head: { flex: 1, minWidth: 0, gap: space[1] },
  name: { ...text("label", "semibold"), color: color.text },
  since: { ...text("meta"), color: color.textMuted },
  cell: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
  },
  cellWords: { flex: 1, minWidth: 0 },
  value: { ...text("label"), color: color.text },
  none: { color: color.textFaint },
  dropped: { color: color.textFaint, textDecorationLine: "line-through" },
});
