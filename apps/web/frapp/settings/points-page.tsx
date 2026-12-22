"use client";

import type { ReactNode } from "react";
import {
  FEATURE_PAGE_WORDS,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import {
  POINTS_HOURS_WORDS as WORDS,
  RULE_BOUNDS,
  TAB_GOAL,
  goalOfView,
  goalView,
  ruleProblem,
  rulesFootnote,
  useGoalRow,
  usePointsHoursRules,
} from "@repo/hooks/points-hours-settings";
import {
  SERVICE_HISTORY_WORDS,
  SERVICE_REVIEW_WORDS,
  ledgerTitle,
  usePointsToolShown,
} from "@repo/hooks/points-tools";
import { STUDY_HOURS_WORDS } from "@repo/hooks/study-hours";
import { usePointWords } from "@repo/hooks/use-point-words";
import type { GoalMetric } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import {
  FeaturePage,
  type FeatureTabParts,
  type FeatureView,
  type OpenFeatureView,
} from "./feature-page";
import { GoalView, Line } from "./goal-view";
import {
  PointsLedgerRow,
  PointsLedgerView,
  ServiceHistoryRow,
  ServiceHistoryView,
  ServiceReviewRow,
  ServiceReviewView,
} from "./points-tools";
import { RowValue } from "./notifications-page";
import { SavedNumberRow } from "./saved-field";
import { StudyHoursRow, StudyHoursView } from "./study-hours";

/**
 * Settings › Chapter › Points and hours (3F9, #7451; R12Chapter): two
 * tabs, Points and Hours, each with its module's switch, then Rules and
 * Goal, Tools, then Who can. Points' Rules are the two limits on points
 * added or taken by hand; Hours' are service hours' point rate and proof
 * switch, with Study hours among its Tools (#8758). A tab's goal opens
 * inside the window (`?view=goal-points`), with everyone's goal and any
 * role's own.
 *
 * Every number saves on its own when its field is left, and
 * points are named in the chapter's own word (#6531). The model is
 * `@repo/hooks/points-hours-settings`; the phone's page is
 * `apps/mobile/frapp/settings/points-screen.tsx`.
 */
export function PointsPage({
  view,
  item,
}: {
  view?: SettingsPageView;
  /** Whose hours the Study hours view opens on (#8758). */
  item?: string;
}) {
  const metric = goalOfView(view);
  const words = usePointWords();
  const tool = pointsTool(view, words, item);
  const opened = metric
    ? {
        key: goalView(metric),
        title: WORDS.goalLabel(metric, words),
        body: <GoalView metric={metric} />,
      }
    : tool;
  return (
    <FeaturePage id="points-and-hours" parts={pointsParts} opened={opened} />
  );
}

function pointsParts(tab: FeatureTab, open: OpenFeatureView): FeatureTabParts {
  const metric = tab.id ? TAB_GOAL[tab.id] : undefined;
  const goal = metric ? <GoalRow metric={metric} open={open} /> : undefined;
  if (tab.id === "points") {
    return {
      rules: <PointsRulesGroup />,
      goal,
      more: <PointsTools open={open} />,
    };
  }
  return {
    rules: <ServiceRulesGroup />,
    goal,
    more: <HoursTools open={open} />,
  };
}

/** A tool's view inside the window: the ledger, service or study hours. */
function pointsTool(
  view: SettingsPageView | undefined,
  words: ReturnType<typeof usePointWords>,
  item?: string,
): FeatureView | undefined {
  if (view === "ledger") {
    return { key: view, title: ledgerTitle(words), body: <PointsLedgerView /> };
  }
  if (view === "service-history") {
    return {
      key: view,
      title: SERVICE_HISTORY_WORDS.title,
      body: <ServiceHistoryView />,
    };
  }
  if (view === "service-review") {
    return {
      key: view,
      title: SERVICE_REVIEW_WORDS.title,
      body: <ServiceReviewView />,
    };
  }
  if (view === "study-hours") {
    return {
      key: view,
      title: STUDY_HOURS_WORDS.title,
      body: <StudyHoursView item={item} />,
      whole: true,
    };
  }
  return undefined;
}

/** Points' Tools: the ledger, for a viewer who can read it. */
function PointsTools({ open }: { open: OpenFeatureView }) {
  const openTool = useOpenTool(open);
  if (!usePointsToolShown("ledger")) return null;
  return (
    <ToolsSection>
      <PointsLedgerRow onOpen={() => openTool("ledger")} />
    </ToolsSection>
  );
}

/** Hours' Tools: study hours, then service hours to review and reviewed. */
function HoursTools({ open }: { open: OpenFeatureView }) {
  const openTool = useOpenTool(open);
  const study = usePointsToolShown("study-hours");
  const service = usePointsToolShown("service-history");
  if (!study && !service) return null;
  return (
    <ToolsSection>
      <StudyHoursRow onOpen={() => openTool("study-hours")} />
      {service ? (
        <>
          <ServiceReviewRow onOpen={() => openTool("service-review")} />
          <ServiceHistoryRow onOpen={() => openTool("service-history")} />
        </>
      ) : null}
    </ToolsSection>
  );
}

function useOpenTool(open: OpenFeatureView) {
  const words = usePointWords();
  return (view: SettingsPageView) => {
    const tool = pointsTool(view, words);
    if (tool) open(tool);
  };
}

/**
 * A tab's tools under their heading. The rows are drawn only for a viewer
 * who has one (the page's other sections are drawn only when given).
 */
function ToolsSection({ children }: { children: ReactNode }) {
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={FEATURE_PAGE_WORDS.sections.tools} />
      <Group>{children}</Group>
    </section>
  );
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

/** A rule's number, as a row that saves on its own (#7573). */
function RuleRow({
  label,
  line,
  value,
  min,
  max,
  disabled,
  locked,
  onSave,
}: {
  label: string;
  line?: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  /** The viewer's role can't change it: a fact with a lock. */
  locked: string | false;
  onSave: (value: number) => Promise<true | string>;
}) {
  return (
    <SavedNumberRow
      title={label}
      meta={line}
      value={String(value)}
      min={min}
      max={max}
      required
      disabled={disabled}
      locked={locked}
      check={(next) => ruleProblem(next, min, max)}
      onSave={(next) => onSave(Number(next))}
    />
  );
}

/** Points › Rules: the two limits on points added or taken by hand. */
function PointsRulesGroup() {
  const { isOffline } = useNetwork();
  const rules = usePointsHoursRules();
  if (!rules.access.reads) return null;
  if (!rules.query.data) return <RulesState rules={rules} rows={2} />;
  const locked = rules.access.manages ? false : WORDS.cantChange;
  return (
    <div
      {...settingMark("points-rules")}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <Group>
        <RuleRow
          label={WORDS.adjustmentsLabel}
          line={WORDS.adjustmentsHint}
          value={rules.rules.adjustments}
          {...RULE_BOUNDS.adjustments}
          disabled={isOffline}
          locked={locked}
          onSave={(value) => rules.saveLimit("adjustments", value)}
        />
        <RuleRow
          label={WORDS.flagLabel(rules.term)}
          line={WORDS.flagHint}
          value={rules.rules.flag}
          {...RULE_BOUNDS.flag}
          disabled={isOffline}
          locked={locked}
          onSave={(value) => rules.saveLimit("flag", value)}
        />
      </Group>
      <Line>{rulesFootnote(WORDS.pointsLead(rules.term))}</Line>
    </div>
  );
}

/** Service hours › Rules: the point rate and the proof switch. */
function ServiceRulesGroup() {
  const { isOffline } = useNetwork();
  const rules = usePointsHoursRules();
  if (!rules.access.reads) return null;
  if (!rules.query.data) return <RulesState rules={rules} rows={2} />;
  const locked = rules.access.manages ? false : WORDS.cantChange;
  const proof = rules.rules.proof;
  return (
    <div
      {...settingMark("service-rules")}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <Group>
        <RuleRow
          label={WORDS.rateLabel(rules.term)}
          value={rules.rules.rate}
          {...RULE_BOUNDS.rate}
          disabled={isOffline}
          locked={locked}
          onSave={(value) => rules.saveRate(value)}
        />
        {proof === null ? null : (
          <Row
            title={WORDS.proofLabel}
            meta={WORDS.proofHint}
            trailing={
              <Switch
                label={WORDS.proofLabel}
                checked={proof}
                disabled={isOffline || rules.pending}
                locked={locked}
                onCheckedChange={(next) =>
                  // The switch is the confirmation; only a failure is said.
                  void rules.saveProof(next).then((landed) => {
                    if (landed !== true)
                      errorToast({
                        line: landed,
                        track: "points-page: landed",
                      });
                  })
                }
              />
            }
          />
        )}
      </Group>
      {/* The rate's worked example is two sentences: under the group, not
          cut short in a row's one line. */}
      <Line>{WORDS.rateLine(rules.rules.rate, rules.term)}</Line>
      <Line>{rulesFootnote()}</Line>
    </div>
  );
}

/** Each goal's Settings entry (`settingMark`). */
const GOAL_MARK: Readonly<Record<GoalMetric, { "data-setting": string }>> = {
  points: settingMark("points-goal"),
  service: settingMark("service-goals"),
};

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
    <Group {...GOAL_MARK[metric]}>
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
            <S.open
              aria-hidden="true"
              className="fr:size-icon-small fr:text-text-faint"
            />
          </>
        }
      />
    </Group>
  );
}
