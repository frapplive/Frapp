import { StyleSheet, View } from "react-native";
import { DIRECTORY_WORDS as WORDS, type ChipCut } from "@repo/hooks";
import type { ChapterRole } from "@repo/hooks/chapter-roles";
import { roleChipFill } from "@repo/theme/role-tint";
import { color, radius, size, space } from "@repo/theme/phone";
import { Chip } from "../ui/chip";
import { LinkButton } from "../ui/section-header";

/**
 * A member's roles under their name, each in its own colour (Paul,
 * 2026-12-17: "make the roles feel more special ... show the roles up by
 * the user's top title"): their title first as a filled chip, then the rest
 * outlined, folded behind "N more". A role with no colour is a plain chip
 * with a hollow dot. Web's `frapp/directory/member-role-line.tsx`; the
 * member's card draws it (`member-card.tsx`).
 */
export function MemberRoleLine({
  titleRole,
  cut,
  surface,
  onToggle,
}: {
  titleRole: ChapterRole | null;
  cut: ChipCut<ChapterRole>;
  /** What the chips sit on, so the title's fill is flattened over it. */
  surface: string;
  onToggle: (expands: boolean) => void;
}) {
  if (!titleRole && cut.shown.length === 0) return null;
  return (
    <View style={styles.line}>
      {titleRole ? (
        <RoleChip
          role={titleRole}
          wash={titleRole.color ? roleChipFill(titleRole.color, surface) : null}
        />
      ) : null}
      {cut.shown.map((role) => (
        <RoleChip key={role.id} role={role} wash={null} />
      ))}
      {cut.toggle ? (
        <LinkButton
          track="member-role-line: more roles"
          size="meta"
          label={
            cut.toggle.expands ? WORDS.moreRoles(cut.hidden) : WORDS.fewerRoles
          }
          onPress={() => onToggle(cut.toggle!.expands)}
        />
      ) : null}
    </View>
  );
}

function RoleChip({ role, wash }: { role: ChapterRole; wash: string | null }) {
  return (
    <Chip
      label={role.name}
      tint={role.color}
      wash={wash}
      lead={
        <View
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={[
            styles.dot,
            role.color ? { backgroundColor: role.color } : styles.hollow,
          ]}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[1.5],
  },
  dot: { width: size.dot, height: size.dot, borderRadius: radius.full },
  hollow: { borderWidth: 1, borderColor: color.controlEdge },
});
