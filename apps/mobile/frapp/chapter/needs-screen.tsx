import { StyleSheet, View } from "react-native";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  CHANNELS_HOME_WORDS,
  CHAPTER_TAB_WORDS,
  LOADING_WORDS,
  SHELL_WORDS,
} from "@repo/validation";
import { space } from "@repo/theme/phone";
import { useShellNav } from "../shell/use-shell-nav";
import { EmptyPlace } from "../ui/empty-place";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { Skeleton, SkeletonNotes } from "../ui/states";
import { layOf, NoteGrid, useNotes } from "./notes";

/**
 * Everything that needs the member (#9142), opened from the two notes on top
 * of the Chapter tab: all of them, soonest first, then the reminders still to
 * come.
 */
export function NeedsScreen() {
  const open = useShellNav();
  const { access } = useShellLook();
  const notes = useNotes(open);
  const { due, ahead, state } = notes;
  return (
    <Screen
      bar={{
        backTo:
          access.kind === "council"
            ? CHAPTER_TAB_WORDS.council
            : SHELL_WORDS.chapter,
      }}
      refreshable
      header={
        <Header title={CHANNELS_HOME_WORDS.needsYou} picture="corkBoard" />
      }
    >
      {state === "coming" ? (
        <Skeleton label={LOADING_WORDS.page(CHANNELS_HOME_WORDS.needsYou)}>
          <SkeletonNotes />
        </Skeleton>
      ) : due.length + ahead.length === 0 ? (
        <EmptyPlace place="needsYou" />
      ) : (
        <View style={styles.page}>
          {due.length > 0 ? (
            <NoteGrid>
              {due.map((note, at) => notes.drawDue(note, layOf(at, due.length)))}
            </NoteGrid>
          ) : null}
          {ahead.length > 0 ? (
            <View>
              <SectionHeader
                title={CHANNELS_HOME_WORDS.remindersSet(ahead.length)}
              />
              <NoteGrid>
                {ahead.map((row, at) =>
                  notes.drawAhead(row, layOf(at, ahead.length)),
                )}
              </NoteGrid>
            </View>
          ) : null}
        </View>
      )}
      {notes.sheets}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[6], paddingTop: space[3] },
});
