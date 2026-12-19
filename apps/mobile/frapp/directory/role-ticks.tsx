import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MEMBER_ROLES_WORDS } from "@repo/hooks/member-roles";
import { nothingMatchesLine } from "@repo/validation";
import { color, size, space, text } from "../theme";
import { AboutMark } from "../ui/about-mark";
import { Checkbox } from "../ui/checkbox";
import { SearchField } from "../ui/field";
import { matchingOptions, PICKER_SEARCH_PAST } from "../ui/picker";
import { EmptyLine } from "../ui/states";

/** One role in the list: ticked when held, each tick saved at once. */
export type RoleTick = {
  id: string;
  name: string;
  held: boolean;
  /** Held, but the viewer may not change it: drawn with a lock. */
  locked?: boolean;
  /** A write is out for it, or it can't be ticked yet. */
  disabled: boolean;
};

/** Past eight roles the list gets a find line, and its sheet stands tall. */
export function roleTicksFind(count: number): boolean {
  return count > PICKER_SEARCH_PAST;
}

/**
 * Roles as one list of ticks (#8284): a member's roles from the Directory
 * (`member-roles-sheet.tsx`) and your own picked roles from Profile
 * (`profile/pick-roles-sheet.tsx`). Past eight a find line narrows it, as
 * every long picker does (`ui/picker.tsx`); a role held but out of the
 * viewer's reach shows a lock whose word says so. Its sheet unmounts it on
 * close, so each opening starts with an empty find.
 */
export function RoleTicks({
  rows,
  onToggle,
}: {
  rows: readonly RoleTick[];
  onToggle: (row: RoleTick, next: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const finds = roleTicksFind(rows.length);
  const shownIds = useMemo(
    () =>
      new Set(
        matchingOptions(
          rows.map((row) => ({ value: row.id, label: row.name })),
          query,
        ).map((option) => option.value),
      ),
    [rows, query],
  );
  const shown = finds ? rows.filter((row) => shownIds.has(row.id)) : rows;
  return (
    <View style={styles.body}>
      {finds ? (
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={MEMBER_ROLES_WORDS.find}
          size="base"
        />
      ) : null}
      {shown.length === 0 && query ? (
        <EmptyLine line={nothingMatchesLine(query)} />
      ) : null}
      {shown.map((row) =>
        row.locked ? (
          <View key={row.id} style={styles.locked} testID="role-locked">
            <Text style={styles.name} numberOfLines={1}>
              {row.name}
            </Text>
            <AboutMark mark="lock" word={MEMBER_ROLES_WORDS.lockedWord} />
          </View>
        ) : (
          <Checkbox
            track="role-ticks: row name"
            key={row.id}
            checked={row.held}
            disabled={row.disabled}
            onCheckedChange={(next) => onToggle(row, next)}
          >
            {row.name}
          </Checkbox>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[1], paddingBottom: space[2] },
  locked: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.touch,
  },
  name: { ...text("label"), flex: 1, color: color.text },
});
