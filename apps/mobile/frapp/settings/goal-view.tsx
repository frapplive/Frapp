import { StyleSheet, View } from "react-native";
import {
  POINTS_HOURS_WORDS as WORDS,
  acceptsDigits,
  goalProblem,
  useGoalSettings,
  type GoalRoleRow,
} from "@repo/hooks/points-hours-settings";
import { featurePage } from "@repo/hooks/settings-feature-page";
import type { GoalMetric } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "../theme";
import { IconButton } from "../ui/button";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { Footnote } from "./feature-page-screen";
import { SavedField } from "./saved-field";

const PAGE_TITLE = featurePage("points-and-hours").title;

/**
 * One goal of Settings › Chapter › Points and hours on the phone (3F9,
 * #7451), pushed from its tab's Goal row (`&view=goal-points`,
 * `goal-service`, `goal-study`): everyone's goal, then any role held to its
 * own, and a picker that sets another role apart. The same words and order
 * as web's `apps/web/frapp/settings/goal-view.tsx`.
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
    const field = (who: string) => WORDS.goalField(who, goal.unit);
    body = (
      <View style={styles.stack}>
        <Footnote>{WORDS.goalLine}</Footnote>
        <SavedField
          label={field(WORDS.everyone)}
          value={goal.everyone}
          keyboardType="number-pad"
          accept={acceptsDigits}
          placeholder={WORDS.noGoal}
          disabled={locked}
          check={(next) => goalProblem(metric, next)}
          onSave={goal.saveEveryone}
        />
        {goal.rows.map((row) => (
          <RoleGoal
            key={row.roleId}
            metric={metric}
            row={row}
            label={field(row.name)}
            locked={locked}
            canRemove={goal.access.manages}
            goal={goal}
          />
        ))}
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
        <Footnote>
          {goal.access.manages
            ? WORDS.goalFootnote
            : `${WORDS.goalFootnote} ${WORDS.cantChange}`}
        </Footnote>
      </View>
    );
  }
  return (
    <Screen
      header={<Header lead="back" backTo={PAGE_TITLE} title={goal.label} />}
    >
      {body}
    </Screen>
  );
}

function RoleGoal({
  metric,
  row,
  label,
  locked,
  canRemove,
  goal,
}: {
  metric: GoalMetric;
  row: GoalRoleRow;
  label: string;
  locked: boolean;
  canRemove: boolean;
  goal: ReturnType<typeof useGoalSettings>;
}) {
  return (
    <View>
      <View style={styles.line}>
        <View style={styles.grow}>
          <SavedField
            label={label}
            value={row.text}
            keyboardType="number-pad"
            accept={acceptsDigits}
            placeholder={WORDS.noGoal}
            disabled={locked}
            check={(next) => goalProblem(metric, next)}
            onSave={(next) => goal.saveRole(row.roleId, next)}
          />
        </View>
        {canRemove && !locked ? (
          <IconButton
            symbol="close"
            size="base"
            label={WORDS.removeRole(row.name, goal.label)}
            onPress={() =>
              void goal.removeRole(row).then((landed) => {
                if (landed !== true) toast({ line: landed });
              })
            }
          />
        ) : null}
      </View>
      <Footnote>{WORDS.roleHint(row.name)}</Footnote>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[3] },
  line: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  grow: { flex: 1 },
  start: { alignItems: "flex-start" },
});
