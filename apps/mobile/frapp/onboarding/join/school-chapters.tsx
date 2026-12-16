import { StyleSheet, Text, View } from "react-native";
import { useMySchoolChapters } from "@repo/hooks";
import { JOIN_WORDS } from "@repo/validation";
import { color, space, text } from "../../theme";
import { Face } from "../../ui/face";
import { Group, Row } from "../../ui/row";

/**
 * Your school's chapters on the no-chapter page, on the phone (#7767):
 * web's `school-chapters.tsx`. After the invites, the live chapters already
 * on Frapp at the person's school, so a brother can't start a second one by
 * accident. Each row is the chapter's name and its member count, never a
 * member's name. Joining takes an invite, so a row opens Paste a link
 * (`onAsk`) under the line that says to ask for one.
 *
 * Nothing at all while it loads, fails or finds none: the group is a hint,
 * and the page's own buttons stay where they were.
 */
export function SchoolChapters({
  enabled = true,
  onAsk,
}: {
  enabled?: boolean;
  onAsk: () => void;
}) {
  const chapters = useMySchoolChapters({ enabled });
  const rows = enabled && !chapters.isError ? (chapters.data ?? []) : [];
  if (rows.length === 0) return null;

  return (
    <View accessibilityLabel={JOIN_WORDS.schoolChapters} style={styles.section}>
      <Group>
        {rows.map((chapter) => {
          const line = JOIN_WORDS.schoolChapterLine(chapter.member_count);
          return (
            <Row
              key={chapter.id}
              lead={<Face name={chapter.name} shape="thing" />}
              title={chapter.name}
              meta={line}
              label={`${chapter.name}, ${line}. ${JOIN_WORDS.askForInvite}`}
              onOpen={onAsk}
            />
          );
        })}
      </Group>
      <Text style={styles.ask}>{JOIN_WORDS.askForInvite}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2] },
  ask: { ...text("meta"), color: color.textMuted, textAlign: "center" },
});
