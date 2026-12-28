import { useRef } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import {
  DIRECTORY_WORDS as WORDS,
  useMemberDisplayNames,
  type DirectoryRow,
} from "@repo/hooks";
import { directoryRowNote } from "@repo/hooks/directory-views";
import { opacity, space } from "@repo/theme/phone";
import { Person } from "@repo/ui/phone/person";
import { firstNameOf } from "@repo/validation";
import { Face } from "@repo/ui/phone/face";
import { type MenuEntry, useThingMenu } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { StatusGlyph } from "@repo/ui/phone/status";

/**
 * Who leads the chapter, over the Directory's list: a face, a first name and
 * the office, running off the screen's edge to be swiped along. A press opens
 * them, and a hold their row's own menu.
 */
export function OfficerStrip({
  rows,
  onOpen,
  menuFor,
}: {
  rows: readonly DirectoryRow[];
  onOpen: (userId: string) => void;
  menuFor?: (row: DirectoryRow) => MenuEntry[];
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="list"
      accessibilityLabel={WORDS.officers}
      contentContainerStyle={styles.strip}
    >
      {rows.map((row) => (
        <Officer
          key={row.member.user_id}
          row={row}
          menu={menuFor?.(row)}
          onOpen={() => onOpen(row.member.user_id)}
        />
      ))}
    </ScrollView>
  );
}

function Officer({
  row,
  menu,
  onOpen,
}: {
  row: DirectoryRow;
  menu?: readonly MenuEntry[];
  onOpen: () => void;
}) {
  const { name, member, columns } = row;
  const note = directoryRowNote(row);
  const faces = useMemberDisplayNames();
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: name, box });
  return (
    <>
      <Pressable
        ref={box}
        {...pressTag("Officer in the Directory")}
        accessibilityRole="button"
        accessibilityLabel={[name, columns.office, note]
          .filter(Boolean)
          .join(", ")}
        {...thing.actions}
        onPress={onOpen}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => (pressed || thing.isOpen) && styles.pressed}
      >
        <Person
          face={
            <Face
              size="strip"
              name={name}
              src={faces.avatarFor(member.user_id)}
              tint={faces.avatarTintFor(member.user_id)}
              badge={
                note ? <StatusGlyph status="waiting" size="badge" /> : undefined
              }
            />
          }
          name={firstNameOf(name) ?? name}
          line={columns.office ?? undefined}
        />
      </Pressable>
      {thing.node}
    </>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    gap: space[2],
    paddingTop: space[1],
  },
  pressed: { opacity: opacity.pressed },
});
