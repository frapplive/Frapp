import { StyleSheet, Text, View } from "react-native";
import {
  DIRECTORY_WORDS as WORDS,
  useMemberDisplayNames,
  type DirectoryRow,
} from "@repo/hooks";
import {
  directoryRowFacts,
  directoryRowMarks,
  directoryRowNote,
} from "@repo/hooks/directory-views";
import { color, size, space, text } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { HoverWord } from "@repo/ui/phone/hover-word";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { StatusSymbol } from "@repo/ui/phone/word-mark";
import { Symbol } from "@repo/ui/phone/symbol";
import type { GiveRoleMode } from "./give-role-mode";

/**
 * A group of member rows, web's `frapp/directory/member-rows.tsx`: a face,
 * the name and one line. A member still setting up wears the yellow waiting
 * symbol, its word on a press. Under a ranking the place leads, drawn once
 * for a shared place, and the total ends the row; the viewer's own row is
 * marked. In the give-a-role mode each row has its box, and the answer for
 * that member once a role was given; out of it a long press opens the row's
 * menu (`menuFor`).
 *
 * A line waits for the roles and the tiers; until then the row draws the name
 * alone, at the row's own height, rather than an office that would change.
 */
export function MemberRows({
  rows,
  onOpen,
  ranked = false,
  words = [],
  mode,
  menuFor,
  laid = false,
}: {
  rows: readonly DirectoryRow[];
  onOpen: (userId: string) => void;
  ranked?: boolean;
  /** What a search looked for, lit in the names. */
  words?: readonly string[];
  mode?: GiveRoleMode;
  /** A row's long-press menu (`useDirectoryRowActions`). */
  menuFor?: (row: DirectoryRow) => MenuEntry[];
  /** A plain list: what they do, or their class, and the year, under the name. */
  laid?: boolean;
}) {
  const faces = useMemberDisplayNames();
  const plain = laid && !ranked && !mode;
  return (
    <Group>
      {rows.map((row, index) => {
        const { userId, draws, spoken, tie, result } = directoryRowMarks(
          row,
          rows[index - 1]?.rank ?? null,
          ranked,
          mode,
        );
        const face = (
          <Face
            size="large"
            name={row.name}
            src={faces.avatarFor(userId)}
            tint={faces.avatarTintFor(userId)}
          />
        );
        const meta = result
          ? result.line
          : !row.lineReady
            ? undefined
            : plain
              ? (directoryRowFacts(row) ?? undefined)
              : (row.line ?? undefined);
        const note = directoryRowNote(row);
        const mark = note ? (
          <StatusSymbol status="waiting" word={note} />
        ) : null;
        const lock =
          plain && row.emailLocked ? (
            <HoverWord word={WORDS.hiddenByApple}>
              <Symbol name="lock" size="small" tint={color.textFaint} />
            </HoverWord>
          ) : null;
        return (
          <Row
            key={userId}
            current={ranked && row.own}
            lead={
              mode ? (
                // R8Bulk keeps the face beside the box, so a member is
                // found by their face while choosing.
                <View style={styles.lead}>
                  {mode.checkbox(row)}
                  {face}
                </View>
              ) : ranked ? (
                <View style={styles.lead}>
                  <Text style={styles.rank} importantForAccessibility="no">
                    {draws ? String(row.rank) : ""}
                  </Text>
                  {face}
                </View>
              ) : (
                face
              )
            }
            title={row.name}
            lit={words}
            meta={meta}
            label={[row.name, spoken, meta].filter(Boolean).join(", ")}
            trailing={
              lock || mark ? (
                <View style={styles.end}>
                  {lock}
                  {mark}
                </View>
              ) : ranked && row.figure ? (
                <Text style={styles.figure}>
                  {tie ? `${tie} · ` : ""}
                  {row.figure}
                </Text>
              ) : undefined
            }
            onOpen={mode ? () => mode.toggle(row) : () => onOpen(userId)}
            menu={mode ? undefined : menuFor?.(row)}
          />
        );
      })}
    </Group>
  );
}

const styles = StyleSheet.create({
  lead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  rank: {
    ...text("meta"),
    minWidth: size.faceSmall,
    textAlign: "right",
    color: color.textMuted,
  },
  figure: { ...text("meta"), color: color.textMuted },
  end: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
