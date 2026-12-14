import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Directory } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { MEMBER_ROLES_WORDS, useMemberRoles } from "@repo/hooks/member-roles";
import { nothingMatchesLine } from "@repo/validation";
import { color, size, space, text } from "../theme";
import { Checkbox } from "../ui/checkbox";
import { SearchField } from "../ui/field";
import { AboutMark } from "../ui/about-mark";
import { matchingOptions, PICKER_SEARCH_PAST } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { EmptyLine } from "../ui/states";
import { toast, toastLine } from "../ui/toast";

/**
 * A member's roles as one list that gives and takes (#7898 row 1), web's
 * Roles dialog (`apps/web/frapp/directory/member-roles.tsx`) as a sheet:
 * every role the viewer may set, ticked when the member holds it, each tick
 * saved at once (`useMemberRoles`), and a role they hold that the viewer
 * can't change drawn with a lock whose word says so. Done closes it; past
 * eight roles a find line narrows the list. Opened from a member's "...",
 * their "No base role yet" Add role, and a Directory row's long press.
 */
/** The phone's toasts: the title, then why. */
const SAY = {
  toast: (line: string) => toast({ line }),
  failedLine: (title: string, error: unknown) =>
    toastLine(title, errorCopy(error)),
};

export function MemberRolesSheet({
  open,
  onClose,
  memberId,
  userId,
  name,
  dir,
  held,
}: {
  open: boolean;
  onClose: () => void;
  /** `members.id`, which the writes take. */
  memberId: string | null;
  /** `users.id`: the rank rules place them by it, and a take reads them again by it. */
  userId: string;
  /** Theirs, under the title. */
  name: string;
  dir: Pick<Directory, "roles" | "givableRolesFor" | "takeableRolesFor">;
  /** The role ids they hold, from the newest read the caller has. */
  held: readonly string[];
}) {
  const standing = { userId, roleIds: held };
  const list = useMemberRoles({
    memberId,
    userId,
    roles: dir.roles,
    givable: dir.givableRolesFor(standing),
    takeable: dir.takeableRolesFor(standing),
    held,
    say: SAY,
  });
  const [query, setQuery] = useState("");
  const finds = list.rows.length > PICKER_SEARCH_PAST;
  const shownIds = useMemo(
    () =>
      new Set(
        matchingOptions(
          list.rows.map((row) => ({ value: row.id, label: row.name })),
          query,
        ).map((option) => option.value),
      ),
    [list.rows, query],
  );
  const rows = finds
    ? list.rows.filter((row) => shownIds.has(row.id))
    : list.rows;
  const close = () => {
    setQuery("");
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      title={MEMBER_ROLES_WORDS.title}
      label={`${MEMBER_ROLES_WORDS.title}: ${name}`}
      height={finds ? "tall" : "fit"}
    >
      <View style={styles.body}>
        {name ? (
          <Text style={styles.line} numberOfLines={1}>
            {name}
          </Text>
        ) : null}
        {finds ? (
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={MEMBER_ROLES_WORDS.find}
            size="base"
          />
        ) : null}
        {rows.length === 0 && query ? (
          <EmptyLine line={nothingMatchesLine(query)} />
        ) : null}
        {rows.map((row) =>
          row.locked ? (
            <View key={row.id} style={styles.locked} testID="role-locked">
              <Text style={styles.name} numberOfLines={1}>
                {row.name}
              </Text>
              <AboutMark mark="lock" word={MEMBER_ROLES_WORDS.lockedWord} />
            </View>
          ) : (
            <Checkbox
              key={row.id}
              checked={row.held}
              disabled={list.pending.has(row.id)}
              onCheckedChange={() => list.toggle(row.id)}
            >
              {row.name}
            </Checkbox>
          ),
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: space[1],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  line: { ...text("meta"), color: color.textMuted, paddingBottom: space[1] },
  locked: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.touch,
  },
  name: { ...text("label"), flex: 1, color: color.text },
});
