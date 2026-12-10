"use client";

import { ChevronRight } from "lucide-react";
import type { FeatureTab, SettingsPageView } from "@repo/hooks";
import {
  POINTS_HOURS_WORDS as WORDS,
  RULE_BOUNDS,
  TAB_GOAL,
  acceptsDigits,
  goalOfView,
  goalView,
  ruleProblem,
  rulesFootnote,
  useGoalRow,
  usePointsHoursRules,
  usePointsTerm,
} from "@repo/hooks/points-hours-settings";
import type { GoalMetric } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Group, Row } from "../ui/row";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import {
  FeaturePage,
  type FeatureTabParts,
  type OpenFeatureView,
} from "./feature-page";
import { GoalView, Line } from "./goal-view";
import { RowValue } from "./notifications-page";
import { SavedField } from "./saved-field";

/**
 * Settings › Chapter › Points and hours (3F9, #7451; R12Chapter): three
 * tabs, Points, Service hours and Study hours, each with its module's
 * switch, then Rules and Goal, then Who can. Points' Rules are the two
 * limits on points added or taken by hand; Service hours' are the point
 * rate and the proof switch. A tab's goal opens inside the window
 * (`?view=goal-points`), with everyone's goal and any role's own.
 *
 * Every number saves on its own when its field is left (rulebook § 9), and
 * points are named in the chapter's own word (#6531). The model is
 * `@repo/hooks/points-hours-settings`; the phone's page is
 * `apps/mobile/frapp/settings/points-screen.tsx`.
 */
export function PointsPage({ view }: { view?: SettingsPageView }) {
  const term = usePointsTerm();
  const metric = goalOfView(view);
  const opened = metric
    ? {
        key: goalView(metric),
        title: WORDS.goalLabel(metric, term),
        body: <GoalView metric={metric} />,
      }
    : undefined;
  return (
    <FeaturePage id="points-and-hours" parts={pointsParts} opened={opened} />
  );
}

function pointsParts(tab: FeatureTab, open: OpenFeatureView): FeatureTabParts {
  const metric = tab.id ? TAB_GOAL[tab.id] : undefined;
  const goal = metric ? <GoalRow metric={metric} open={open} /> : undefined;
  // Tools (the points ledger, service history, study zones) join each tab
  // here as `tools`.
  if (tab.id === "points") return { rules: <PointsRulesGroup />, goal };
  if (tab.id === "service") return { rules: <ServiceRulesGroup />, goal };
  return { goal };
}

/** The rules' states: nothing without the read, a skeleton, a retry. */
function RulesState({
  rules,
  rows,
}: {
  rules: ReturnType<typeof usePointsHoursRules>;
  rows: number;
}) {
  if (rules.query.isError) {
    return (
      <ErrorCard
        title={WORDS.rulesFailed}
        error={rules.query.error ?? undefined}
        onRetry={() => void rules.query.refetch()}
        retrying={rules.query.isFetching}
      />
    );
  }
  return (
    <Group>
      {Array.from({ length: rows }, (_, index) => (
        <SkeletonRow key={index} lead="none" />
      ))}
    </Group>
  );
}

/** One number rule: its field, and the line saying what it does. */
function RuleField({
  label,
  line,
  value,
  min,
  max,
  disabled,
  onSave,
}: {
  label: string;
  line: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  onSave: (value: number) => Promise<true | string>;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <SavedField
        label={label}
        value={String(value)}
        inputMode="numeric"
        accept={acceptsDigits}
        required
        className="fr:w-field-area"
        disabled={disabled}
        check={(next) => ruleProblem(next, min, max)}
        onSave={(next) => onSave(Number(next))}
      />
      <Line>{line}</Line>
    </div>
  );
}

/** Points › Rules: the two limits on points added or taken by hand. */
function PointsRulesGroup() {
  const { isOffline } = useNetwork();
  const rules = usePointsHoursRules();
  if (!rules.access.reads) return null;
  if (!rules.query.data) return <RulesState rules={rules} rows={2} />;
  const locked = !rules.access.manages || isOffline;
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <RuleField
        label={WORDS.adjustmentsLabel}
        line={WORDS.adjustmentsHint}
        value={rules.rules.adjustments}
        {...RULE_BOUNDS.adjustments}
        disabled={locked}
        onSave={(value) => rules.saveLimit("adjustments", value)}
      />
      <RuleField
        label={WORDS.flagLabel(rules.term)}
        line={WORDS.flagHint}
        value={rules.rules.flag}
        {...RULE_BOUNDS.flag}
        disabled={locked}
        onSave={(value) => rules.saveLimit("flag", value)}
      />
      <Line>
        {rulesFootnote(rules.access.manages, WORDS.pointsLead(rules.term))}
      </Line>
    </div>
  );
}

/** Service hours › Rules: the point rate and the proof switch. */
function ServiceRulesGroup() {
  const { isOffline } = useNetwork();
  const rules = usePointsHoursRules();
  if (!rules.access.reads) return null;
  if (!rules.query.data) return <RulesState rules={rules} rows={2} />;
  const locked = !rules.access.manages || isOffline;
  const proof = rules.rules.proof;
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <RuleField
        label={WORDS.rateLabel(rules.term)}
        line={WORDS.rateLine(rules.rules.rate, rules.term)}
        value={rules.rules.rate}
        {...RULE_BOUNDS.rate}
        disabled={locked}
        onSave={(value) => rules.saveRate(value)}
      />
      {proof === null ? null : (
        <Group>
          <Row
            title={WORDS.proofLabel}
            meta={WORDS.proofHint}
            trailing={
              <Switch
                label={WORDS.proofLabel}
                checked={proof}
                disabled={locked || rules.pending}
                onCheckedChange={(next) =>
                  // The switch is the confirmation; only a failure is said.
                  void rules.saveProof(next).then((landed) => {
                    if (landed !== true) toast({ line: landed });
                  })
                }
              />
            }
          />
        </Group>
      )}
      <Line>{rulesFootnote(rules.access.manages)}</Line>
    </div>
  );
}

/** A tab's Goal: one row with everyone's goal, opening the goal's view. */
function GoalRow({
  metric,
  open,
}: {
  metric: GoalMetric;
  open: OpenFeatureView;
}) {
  const goal = useGoalRow(metric);
  if (!goal.access.reads) return null;
  return (
    <Group>
      <Row
        title={goal.label}
        onOpen={() =>
          open({
            key: goalView(metric),
            title: goal.label,
            body: <GoalView metric={metric} />,
          })
        }
        trailing={
          <>
            {goal.value ? <RowValue>{goal.value}</RowValue> : null}
            <ChevronRight
              aria-hidden="true"
              className="fr:size-icon-small fr:text-text-faint"
            />
          </>
        }
      />
    </Group>
  );
}
