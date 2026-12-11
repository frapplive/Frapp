import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useRecordWhatsNewSeen } from "@repo/hooks";
import {
  FRESH_RELEASE_NOTE_CAPTION,
  RELEASE_NOTES,
  SHELL_WORDS,
  WHATS_NEW_PAGE_WORDS,
  allReleaseNoteChanges,
  formatReleaseNoteDate,
  freshReleaseNoteLines,
  nothingMatchesLine,
  releaseNoteChangeMeta,
  releaseNoteChangesByDate,
  releaseNoteVersion,
  searchReleaseNoteChanges,
} from "@repo/validation";
import { markWhatsNewRead } from "@/lib/whats-new";
import { useFreshReleaseLines } from "@/lib/whats-new-fresh";
import { color, size, space, text } from "../theme";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";

/**
 * What's new on the phone (3H, #7693; board P3HPhoneWhatsNew), pushed from
 * Profile's menu and Settings: every change under its day, each with the
 * part of the app it touched over it, as the sheet that opens after an
 * update draws them (`whats-new-host.tsx`), and one search over them all
 * (`searchReleaseNoteChanges`, the same as web's page). The notes ship in
 * the bundle, so it reads offline.
 *
 * Kept from today's screen (`app/(app)/whats-new.tsx`): opening it records
 * the newest entry as read on this phone and on the account (#4043), and the
 * lines the latest update brought are set apart, here in semibold under one
 * caption (`freshReleaseNoteLines`; Paul, 2026-11-16). Today's entry titles
 * and Web / Mobile subheadings are not drawn: the board puts where a change
 * is in the line over it instead ("Chat, Mobile").
 */
export function WhatsNewScreen() {
  const router = useRouter();
  const { mutate: recordOnAccount } = useRecordWhatsNewSeen();
  useEffect(() => {
    const newest = RELEASE_NOTES[0];
    if (!newest) return;
    const version = releaseNoteVersion(newest);
    void markWhatsNewRead(version);
    recordOnAccount(version);
    // Once per visit; `mutate` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [typed, setTyped] = useState("");
  const query = useDeferredValue(typed);
  const all = useMemo(() => allReleaseNoteChanges(RELEASE_NOTES), []);
  const days = useMemo(
    () => releaseNoteChangesByDate(searchReleaseNoteChanges(all, query)),
    [all, query],
  );
  const freshLines = useFreshReleaseLines();
  const fresh = useMemo(() => {
    const lines = new Set<string>();
    for (const note of RELEASE_NOTES) {
      for (const line of freshReleaseNoteLines(note, freshLines)) lines.add(line);
    }
    return lines;
  }, [freshLines]);

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={SHELL_WORDS.profile}
          onLead={() => router.back()}
          title={WHATS_NEW_PAGE_WORDS.title}
        />
      }
    >
      <View style={styles.page}>
        <View style={styles.inset}>
          <SearchField
            value={typed}
            onChange={setTyped}
            placeholder={WHATS_NEW_PAGE_WORDS.search(all.length)}
          />
          {fresh.size > 0 ? (
            <Text style={styles.caption}>{FRESH_RELEASE_NOTE_CAPTION}</Text>
          ) : null}
        </View>
        {days.length === 0 ? (
          <Group>
            <EmptyLine line={nothingMatchesLine(query)} />
          </Group>
        ) : null}
        {days.map((day) => (
          <View key={day.date} style={styles.day}>
            <SectionHeader
              title={formatReleaseNoteDate(day.date)}
              count={day.changes.length}
            />
            <Group>
              {day.changes.map((change) => {
                const isFresh = fresh.has(change.line);
                return (
                  <View
                    key={`${change.place}:${change.line}`}
                    style={styles.change}
                    accessible
                    accessibilityLabel={`${isFresh ? "New: " : ""}${releaseNoteChangeMeta(change.line, change.place)}. ${change.line}`}
                  >
                    <Text style={styles.meta}>
                      {releaseNoteChangeMeta(change.line, change.place)}
                    </Text>
                    <Text style={[styles.line, isFresh && styles.fresh]}>
                      {change.line}
                    </Text>
                  </View>
                );
              })}
            </Group>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset, gap: space[2] },
  caption: { ...text("small"), color: color.textMuted },
  day: { gap: space[2] },
  change: {
    gap: space[0.5],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
  },
  meta: { ...text("small"), color: color.textMuted },
  line: { ...text("body"), color: color.text },
  fresh: { ...text("body", "semibold") },
});
