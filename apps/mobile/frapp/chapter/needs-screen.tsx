import { StyleSheet, View } from "react-native";
import { useShellLook } from "@repo/hooks/shell-look";
import { CHANNELS_HOME_WORDS, LOADING_WORDS } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { layOf, type NoteLay } from "@repo/ui/phone/note";
import { tabLabel } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { EmptyPlace } from "../ui/empty-place";
import { Header } from "../ui/header";
import { PaperGrid } from "../ui/paper";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonNotes } from "../ui/states";
import { useFirstStepsNote } from "./first-steps";
import { useNotes } from "./notes";

/**
 * Everything that needs the member (#9142), opened from the two notes on top
 * of the Chapter tab: all of them, soonest first, then the reminders still to
 * come. Where a read failed it says so over what did load.
 */
export function NeedsScreen() {
  const open = useShellNav();
  const { access } = useShellLook();
  const notes = useNotes(open);
  const steps = useFirstStepsNote(open);
  const { ahead, state } = notes;
  const waiting = [
    ...(steps.draw ? [steps.draw] : []),
    ...notes.due.map((note) => (lay: NoteLay) => notes.drawDue(note, lay)),
  ];
  return (
    <Screen
      bar={{
        backTo: tabLabel("chapter", access.kind === "council"),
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
      ) : state === "in" && waiting.length + ahead.length === 0 ? (
        <EmptyPlace place="needsYou" />
      ) : (
        <View style={styles.page}>
          {state === "missing" ? (
            <ErrorCard
              title={CHANNELS_HOME_WORDS.needsYouFailed}
              error={notes.missing.error}
              retrying={notes.missing.retrying}
              onRetry={notes.missing.retry}
            />
          ) : null}
          {waiting.length > 0 ? (
            <PaperGrid>
              {waiting.map((draw, at) => draw(layOf(at, waiting.length)))}
            </PaperGrid>
          ) : null}
          {ahead.length > 0 ? (
            <View>
              <SectionHeader
                title={CHANNELS_HOME_WORDS.remindersSet(ahead.length)}
              />
              <PaperGrid>
                {ahead.map((row, at) =>
                  notes.drawAhead(row, layOf(at, ahead.length)),
                )}
              </PaperGrid>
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
