"use client";

import {
  POINTS_HOURS_WORDS as WORDS,
  goalProblem,
  useGoalSettings,
} from "@repo/hooks/points-hours-settings";
import { goalTypedMax } from "@repo/hooks/module-settings";
import { CONTROL_WORDS, type GoalMetric } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { IconButton } from "../ui/icon-button";
import { Picker } from "../ui/picker";
import { Group } from "../ui/row";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { SavedNumberRow } from "./saved-field";

/**
 * One goal of Settings › Chapter › Points and hours (3F9, #7451), opened
 * inside the window from its tab's Goal row: the goal everyone works toward,
 * then any role held to its own, and a picker that sets another role apart.
 * Each number is a row of its own and saves on its own when it is left
 * (#7573); an empty one is no goal. A member holding several roles set apart answers to their
 * highest-ranked one (today's `module-goals.tsx`, in the same words).
 *
 * The phone's is `apps/mobile/frapp/settings/goal-view.tsx`.
 */
export function GoalView({ metric }: { metric: GoalMetric }) {
  const { isOffline } = useNetwork();
  const goal = useGoalSettings(metric);
  if (!goal.access.reads) return null;
  if (goal.failed) {
    return (
      <ErrorCard
        title={WORDS.goalsFailed}
        error={goal.goals.error ?? goal.roles.error ?? undefined}
        onRetry={goal.retry}
        retrying={goal.goals.isFetching || goal.roles.isFetching}
      />
    );
  }
  if (goal.loading) {
    return (
      <Group>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Group>
    );
  }
  const locked = !goal.access.manages || isOffline;
  // A viewer who can't change goals reads each as a fact with a lock.
  const role = goal.access.manages ? false : WORDS.cantChange;
  const max = goalTypedMax(metric);
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <Line>{WORDS.goalLine}</Line>
      <Group>
        <SavedNumberRow
          title={WORDS.everyone}
          value={goal.everyone}
          unit={goal.unit}
          min={1}
          max={max}
          placeholder={WORDS.noGoal}
          disabled={locked}
          locked={role}
          check={(next) => goalProblem(metric, next)}
          onSave={goal.saveEveryone}
        />
        {goal.rows.map((row) => (
          // A role's own goal: the line over the group says what it does,
          // once, not under every role (#7573).
          <SavedNumberRow
            key={row.roleId}
            title={row.name}
            value={row.text}
            unit={goal.unit}
            min={1}
            max={max}
            placeholder={WORDS.noGoal}
            disabled={locked}
            locked={role}
            check={(next) => goalProblem(metric, next)}
            onSave={(next) => goal.saveRole(row.roleId, next)}
            trailing={
              goal.access.manages ? (
                <IconButton
                  label={WORDS.removeRole(row.name, goal.label)}
                  word={CONTROL_WORDS.remove}
                  disabled={locked}
                  onClick={() =>
                    void goal.removeRole(row).then((landed) => {
                      if (landed !== true)
                        errorToast({
                          line: landed,
                          track: "goal-view: landed",
                        });
                    })
                  }
                >
                  <S.close aria-hidden="true" className="fr:size-icon-small" />
                </IconButton>
              ) : null
            }
          />
        ))}
      </Group>
      {goal.rows.length > 0 ? <Line>{WORDS.roleEmpty}</Line> : null}
      {goal.canAdd ? (
        <div>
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
        </div>
      ) : null}
    </div>
  );
}

/** A muted line under a field or a group: what it does, who can change it. */
export function Line({ children }: { children: string }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}
