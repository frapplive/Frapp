import { StyleSheet, View } from "react-native";
import {
  POINTS_HOURS_WORDS as WORDS,
  goalProblem,
  useGoalSettings,
} from "@repo/hooks/points-hours-settings";
import { goalTypedMax } from "@repo/hooks/module-settings";
import { featurePage } from "@repo/hooks/settings-feature-page";
import type { GoalMetric } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { AtInset } from "@repo/ui/phone/edge";
import { Header } from "../ui/header";
import { Picker } from "@repo/ui/phone/picker";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast } from "@repo/ui/phone/toast";
import { SavedNumberRow } from "./saved-field";

const PAGE_TITLE = featurePage("points-and-hours").title;

/**
 * One goal of Settings › Chapter › Points and hours on the phone (3F9,
 * #7451), pushed from its tab's Goal row (`&view=goal-points`,
 * `goal-service`): everyone's goal, then any role held to its own, and a
 * picker that sets another role apart. The same words and order as web's
 * `apps/web/frapp/settings/goal-view.tsx`.
 */
export function GoalScreen({ metric }: { metric: GoalMetric }) {
  const { isOffline } = useConnection();
  const goal = useGoalSettings(metric);
  let body = null;
  if (!goal.access.reads) {
    body = null;
  } else if (goal.failed) {
    body = (
      <ErrorCard
        title={WORDS.goalsFailed}
        error={goal.goals.error ?? goal.roles.error}
        onRetry={goal.retry}
        retrying={goal.goals.isFetching || goal.roles.isFetching}
      />
    );
  } else if (goal.loading) {
    body = (
      <Group>
        <SkeletonRow lead="none" size="base" />
        <SkeletonRow lead="none" size="base" />
      </Group>
    );
  } else {
    const locked = !goal.access.manages || isOffline;
    // A viewer who can't change goals reads each as a fact with a lock.
    const role = goal.access.manages ? false : WORDS.cantChange;
    const max = goalTypedMax(metric);
    body = (
      <AtInset style={styles.stack}>
        <GroupNote>{WORDS.goalLine}</GroupNote>
        <Group>
          <SavedNumberRow
            title={WORDS.everyone}
            value={goal.everyone}
            unit={goal.unit}
            max={max}
            placeholder={WORDS.noGoal}
            disabled={locked}
            locked={role}
            check={(next) => goalProblem(metric, next)}
            onSave={goal.saveEveryone}
          />
          {goal.rows.map((row) => (
            // A role's own goal: the line over the group says what it does,
            // once, not under every role (#7573), as web.
            <SavedNumberRow
              key={row.roleId}
              title={row.name}
              value={row.text}
              unit={goal.unit}
              max={max}
              placeholder={WORDS.noGoal}
              disabled={locked}
              locked={role}
              check={(next) => goalProblem(metric, next)}
              onSave={(next) => goal.saveRole(row.roleId, next)}
              trailing={
                goal.access.manages && !locked ? (
                  <IconButton
                    track="goal-view: remove role"
                    symbol="close"
                    size="small"
                    label={WORDS.removeRole(row.name, goal.label)}
                    onPress={() =>
                      void goal.removeRole(row).then((landed) => {
                        if (landed !== true)
                          errorToast({
                            line: landed,
                            track: "goal-view: landed",
                          });
                      })
                    }
                  />
                ) : null
              }
            />
          ))}
        </Group>
        {goal.rows.length > 0 ? <GroupNote>{WORDS.roleEmpty}</GroupNote> : null}
        {goal.canAdd ? (
          <View style={styles.start}>
            <Picker<string>
              value={null}
              placeholder={WORDS.addRole}
              label={WORDS.addRole}
              disabled={isOffline}
              options={goal.unset.map((role) => ({
                value: role.id,
                label: role.name,
              }))}
              onChange={goal.addRole}
            />
          </View>
        ) : null}
      </AtInset>
    );
  }
  return (
    <Screen
      bar={{ backTo: PAGE_TITLE }}

      header={<Header title={goal.label} />}
    >
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[3] },
  start: { alignItems: "flex-start" },
});
