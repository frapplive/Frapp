import { StyleSheet, View } from "react-native";
import { useShellLook } from "@repo/hooks/shell-look";
import { CHANNELS_HOME_WORDS, LOADING_WORDS } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { tabLabel } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonTasks } from "@repo/ui/phone/skeleton";
import { useFirstStepsCard } from "./first-steps";
import { useNeedsCards } from "./needs-cards";
import { TaskStack } from "@repo/ui/phone/task-card";

/**
 * Everything that needs the member (#9142), opened from the two cards
 * on the Chapter tab: all of them, one under another, soonest first, then the reminders still to
 * come. Where a read failed it says so over what did load.
 */
export function NeedsScreen() {
  const open = useShellNav();
  const { access } = useShellLook();
  const needs = useNeedsCards(open);
  const steps = useFirstStepsCard(open);
  const { ahead, state } = needs;
  const waiting = [
    ...(steps.card ? [steps.card] : []),
    ...needs.due.map(needs.drawDue),
  ];
  return (
    <Screen
      bar={{
        backTo: tabLabel("chapter", access.kind === "council"),
      }}
      refreshable
      header={<Header title={CHANNELS_HOME_WORDS.needsYou} />}
    >
      {state === "coming" ? (
        <Skeleton label={LOADING_WORDS.page(CHANNELS_HOME_WORDS.needsYou)}>
          <SkeletonTasks />
        </Skeleton>
      ) : state === "in" && waiting.length + ahead.length === 0 ? (
        <EmptyPlace place="needsYou" />
      ) : (
        <View style={styles.page}>
          {state === "missing" ? (
            <ErrorCard
              title={CHANNELS_HOME_WORDS.needsYouFailed}
              error={needs.missing.error}
              retrying={needs.missing.retrying}
              onRetry={needs.missing.retry}
            />
          ) : null}
          {waiting.length > 0 ? <TaskStack>{waiting}</TaskStack> : null}
          {ahead.length > 0 ? (
            <View>
              <SectionHeader
                title={CHANNELS_HOME_WORDS.remindersSet(ahead.length)}
              />
              <TaskStack>{ahead.map(needs.drawAhead)}</TaskStack>
            </View>
          ) : null}
        </View>
      )}
      {needs.sheets}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[6], paddingTop: space[3] },
});
