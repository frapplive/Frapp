import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import {
  RELEASE_NOTES,
  formatReleaseNoteDate,
  releaseNoteChangeMeta,
  releaseNoteGroups,
} from "@repo/validation";
import { color, size, space, text } from "../../theme";
import { Header } from "../../ui/header";
import { Group } from "../../ui/row";
import { Screen } from "../../ui/screen";
import { LinkButton, SectionHeader } from "../../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonLine, SkeletonRow } from "../../ui/states";

/**
 * What's new and the system screens on the phone (proposed, #7423), the
 * same as web's (`apps/web/frapp/gallery/sheet/whats-new.tsx` and
 * `system.tsx`): the real notes under their days, the error card, one line
 * for an address with no screen, and the still shape of what is loading.
 */
export function WhatsNewSheet() {
  const router = useRouter();
  const days = RELEASE_NOTES.slice(0, 3).map((note) => ({
    date: note.date,
    changes: releaseNoteGroups(note).flatMap((group) =>
      group.lines.map((line) => ({ line, place: group.place })),
    ),
  }));
  return (
    <Screen header={<Header lead="back" backTo="Profile" onLead={() => router.back()} title="What's new" />}>
      <View style={styles.days}>
        {days.map((day) => (
          <View key={day.date} style={styles.day}>
            <SectionHeader title={formatReleaseNoteDate(day.date)} count={day.changes.length} />
            <Group>
              {day.changes.map((change, index) => (
                <View key={change.line} style={[styles.change, index > 0 && styles.rule]}>
                  <Text style={styles.meta}>{releaseNoteChangeMeta(change.line, change.place)}</Text>
                  <Text style={styles.line}>{change.line}</Text>
                </View>
              ))}
            </Group>
          </View>
        ))}
      </View>
    </Screen>
  );
}

export function ErrorSheet() {
  const router = useRouter();
  return (
    <Screen header={<Header lead="back" backTo="Calendar" onLead={() => router.back()} />}>
      <View style={styles.inset}>
        <ErrorCard
          title="Something broke on our side"
          body="The error has been reported. Trying again usually clears it."
          onRetry={() => {}}
        />
      </View>
    </Screen>
  );
}

export function NotFoundSheet() {
  const router = useRouter();
  return (
    <Screen header={<Header lead="back" backTo="Chat" onLead={() => router.back()} title="Not found" />}>
      <Group>
        <EmptyLine
          line="This screen doesn't exist, or it moved."
          action={<LinkButton label="Go to Chat" onPress={() => {}} />}
        />
      </Group>
    </Screen>
  );
}

export function LoadingSheet() {
  return (
    <Screen header={<Header title="Calendar" />}>
      <Skeleton label="Loading Calendar">
        <View style={styles.days}>
          <View style={styles.inset}>
            <SkeletonLine width="short" />
          </View>
          <Group>
            <SkeletonRow width="long" />
            <SkeletonRow />
            <SkeletonRow width="long" />
          </Group>
          <View style={styles.inset}>
            <SkeletonLine width="short" />
          </View>
          <Group>
            <SkeletonRow />
            <SkeletonRow width="long" />
          </Group>
        </View>
      </Skeleton>
    </Screen>
  );
}

const styles = StyleSheet.create({
  days: { gap: space[4] },
  day: { gap: space[2] },
  inset: { paddingHorizontal: size.screenInset },
  change: {
    gap: space[0.5],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
  },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  meta: { ...text("small"), color: color.textMuted },
  line: { ...text("body"), color: color.text },
});
