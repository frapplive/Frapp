import { StyleSheet, Text, View } from "react-native";
import {
  FRESH_RELEASE_NOTE_CAPTION,
  formatReleaseNoteDate,
  freshReleaseNoteLines,
  releaseNoteGroups,
  type ReleaseNote,
} from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { SectionHeader } from "@/components/list-section";
import { ReleaseNoteChangeCard } from "@/components/whats-new/release-note-change-card";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { useFreshReleaseLines } from "@/lib/whats-new-fresh";

/**
 * One What's new entry on the What's new screen (`app/(app)/whats-new.tsx`):
 * a date header (written out, never "Nov 7"), the entry's title, and one card
 * per change (`ReleaseNoteChangeCard`, #5571), never a paragraph of bullets.
 * The changes true on both come first; the phone-only and web-only ones
 * follow under a Mobile and a Web subheading (`releaseNoteGroups`), as on the
 * web. An entry from before the split is one list.
 *
 * Lines that came with this phone's latest update are semibold, under a
 * one-line caption saying so, when the entry also holds older lines
 * (`freshReleaseNoteLines`; Paul, 2026-11-16). `fresh` overrides what
 * `lib/whats-new-fresh.ts` worked out, for tests.
 */
export function ReleaseNoteEntry({
  note,
  fresh,
}: {
  note: ReleaseNote;
  fresh?: readonly string[];
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const phoneFresh = useFreshReleaseLines();
  const marked = freshReleaseNoteLines(note, fresh ?? phoneFresh);

  return (
    <View>
      <SectionHeader>{formatReleaseNoteDate(note.date)}</SectionHeader>
      <View style={styles.entry}>
        <View>
          <Text style={styles.title} accessibilityRole="header">
            {note.title}
          </Text>
          {marked.size > 0 ? (
            <Text style={styles.caption}>{FRESH_RELEASE_NOTE_CAPTION}</Text>
          ) : null}
        </View>
        {releaseNoteGroups(note).map((group) => (
          <View key={group.place} style={styles.group}>
            {group.label ? (
              <Text style={styles.groupLabel} accessibilityRole="header">
                {group.label}
              </Text>
            ) : null}
            {group.lines.map((change) => (
              <ReleaseNoteChangeCard
                key={change}
                line={change}
                place={group.place}
                fresh={marked.has(change)}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    entry: {
      gap: tokens.spacing.md,
    },
    title: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
    },
    // Says what the semibold lines are, right under the title it belongs to.
    caption: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    group: {
      gap: tokens.spacing.sm,
    },
    // A Web or Mobile subheading: the label role, a step above the cards.
    groupLabel: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
    },
  });
}
