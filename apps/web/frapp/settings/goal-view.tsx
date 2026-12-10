"use client";

import { X } from "lucide-react";
import {
  POINTS_HOURS_WORDS as WORDS,
  acceptsDigits,
  goalProblem,
  useGoalSettings,
  type GoalRoleRow,
} from "@repo/hooks/points-hours-settings";
import type { GoalMetric } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { IconButton } from "../ui/icon-button";
import { Picker } from "../ui/picker";
import { Group } from "../ui/row";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { SavedField } from "./saved-field";

/**
 * One goal of Settings › Chapter › Points and hours (3F9, #7451), opened
 * inside the window from its tab's Goal row: the goal everyone works toward,
 * then any role held to its own, and a picker that sets another role apart.
 * Each number saves on its own when its field is left; an empty one is no
 * goal. A member holding several roles set apart answers to their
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
  const field = (who: string) => WORDS.goalField(who, goal.unit);
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <Line>{WORDS.goalLine}</Line>
      <SavedField
        label={field(WORDS.everyone)}
        value={goal.everyone}
        inputMode="numeric"
        accept={acceptsDigits}
        placeholder={WORDS.noGoal}
        className="fr:w-field-area"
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
      <Line>
        {goal.access.manages
          ? WORDS.goalFootnote
          : `${WORDS.goalFootnote} ${WORDS.cantChange}`}
      </Line>
    </div>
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
    <div className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:flex fr:items-end fr:gap-2">
        <SavedField
          label={label}
          value={row.text}
          inputMode="numeric"
          accept={acceptsDigits}
          placeholder={WORDS.noGoal}
          className="fr:w-field-area"
          disabled={locked}
          check={(next) => goalProblem(metric, next)}
          onSave={(next) => goal.saveRole(row.roleId, next)}
        />
        {canRemove ? (
          <IconButton
            label={WORDS.removeRole(row.name, goal.label)}
            disabled={locked}
            onClick={() =>
              void goal.removeRole(row).then((landed) => {
                if (landed !== true) toast({ line: landed });
              })
            }
          >
            <X aria-hidden="true" className="fr:size-icon-small" />
          </IconButton>
        ) : null}
      </div>
      <Line>{WORDS.roleHint(row.name)}</Line>
    </div>
  );
}

/** A muted line under a field or a group: what it does, who can change it. */
export function Line({ children }: { children: string }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}
