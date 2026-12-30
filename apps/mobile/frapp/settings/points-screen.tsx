import { StyleSheet, View } from "react-native";
import { usePermissionList, type FeatureTab } from "@repo/hooks";
import {
  POINTS_HOURS_WORDS as WORDS,
  RULE_BOUNDS,
  TAB_GOAL,
  goalView,
  pointsHoursAccess,
  ruleProblem,
  useGoalRow,
  usePointsHoursRules,
  usePointsRulesComing,
} from "@repo/hooks/points-hours-settings";
import type { GoalMetric } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { space } from "@repo/theme/phone";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { AtInset } from "@repo/ui/phone/edge";
import { Skeleton, SkeletonRow, SkeletonWords } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { errorToast } from "@repo/ui/phone/toast";
import { FeaturePageScreen } from "./feature-page-screen";
import { SavedNumberRow } from "./saved-field";
import {
  PointsLedgerRow,
  ServiceHistoryRow,
  ServiceReviewRow,
  StudyHoursRow,
} from "./points-tools";
import { FEATURE_PAGE_WORDS } from "@repo/hooks/settings-feature-page";
import { usePointsToolShown } from "@repo/hooks/points-tools";
import { settingTestId } from "@repo/hooks/settings-search";

/**
 * Settings › Chapter › Points and hours on the phone (3F9, #7451;
 * R12Phones): the same tabs, sections, words and order as web's
 * `apps/web/frapp/settings/points-page.tsx`. Points' Rules are the two
 * limits on points added or taken by hand; Hours' are service hours' point
 * rate and proof switch, with Study hours in its Tools (#8758). A tab's
 * goal is its own screen (`&view=goal-points`, `goal-view.tsx`).
 */
export function PointsScreen({
  tab,
  can,
  straight,
}: {
  tab?: string;
  can?: string;
  straight?: boolean;
}) {
  const { reads } = pointsHoursAccess(usePermissionList());
  const rulesComing = usePointsRulesComing();
  return (
    <FeaturePageScreen
      id="points-and-hours"
      tab={tab}
      can={can}
      straight={straight}
      parts={(shown) => ({ ...pointsParts(shown, reads), rulesComing })}
    />
  );
}

/**
 * What a tab holds. Its rules and goal are left out whole for someone who
 * can't read them, so a chair who only manages study hours gets no heading
 * over nothing (#8758).
 */
function pointsParts(tab: FeatureTab, reads: boolean) {
  const metric = tab.id ? TAB_GOAL[tab.id] : undefined;
  const goal = metric && reads ? <GoalRow metric={metric} /> : undefined;
  if (tab.id === "points") {
    return {
      rules: reads ? <PointsRulesGroup /> : undefined,
      goal,
      more: <PointsTools />,
    };
  }
  return {
    rules: reads ? <ServiceRulesGroup /> : undefined,
    goal,
    more: <HoursTools />,
  };
}

/** The rules before they are read, in either tab's shape, or a retry. */
function RulesState({
  rules,
}: {
  rules: ReturnType<typeof usePointsHoursRules>;
}) {
  if (rules.query.isError) {
    return (
      <ErrorCard
        title={WORDS.rulesFailed}
        error={rules.query.error}
        onRetry={() => void rules.query.refetch()}
        retrying={rules.query.isFetching}
      />
    );
  }
  return (
    <Skeleton label={FEATURE_PAGE_WORDS.sections.rules}>
      <View style={styles.stack}>
        <Group>
          <SkeletonRow lead="none" size="base" meta={false} />
          <SkeletonRow lead="none" size="base" />
        </Group>
        <AtInset>
          <SkeletonWords size="meta" />
        </AtInset>
      </View>
    </Skeleton>
  );
}

/** A rule's number, as a row that saves on its own (#7573), as web's. */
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
  const { isOffline } = useConnection();
  const rules = usePointsHoursRules();
  if (!rules.access.reads) return null;
  if (!rules.query.data) return <RulesState rules={rules} />;
  const locked = rules.access.manages ? false : WORDS.cantChange;
  return (
    <View testID={settingTestId("points-rules")} style={styles.stack}>
      <Group>
        <RuleRow
          label={WORDS.adjustmentsLabel}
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
      <GroupNote>{WORDS.pointsLead(rules.term)}</GroupNote>
    </View>
  );
}

/** Hours › Rules: the point rate and the proof switch. */
function ServiceRulesGroup() {
  const { isOffline } = useConnection();
  const rules = usePointsHoursRules();
  if (!rules.access.reads) return null;
  if (!rules.query.data) return <RulesState rules={rules} />;
  const locked = rules.access.manages ? false : WORDS.cantChange;
  const proof = rules.rules.proof;
  return (
    <View testID={settingTestId("service-rules")} style={styles.stack}>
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
            size="large"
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
                        track: "points-screen: landed",
                      });
                  })
                }
              />
            }
          />
        )}
      </Group>
      <GroupNote>{WORDS.rateLine(rules.rules.rate, rules.term)}</GroupNote>
    </View>
  );
}

/** Each goal's Settings entry (`settingTestId`). */
const GOAL_MARK: Readonly<Record<GoalMetric, string>> = {
  points: settingTestId("points-goal"),
  service: settingTestId("service-goals"),
};

/** A tab's Goal: one row with everyone's goal, pushing the goal's screen. */
function GoalRow({ metric }: { metric: GoalMetric }) {
  const open = useShellNav();
  const goal = useGoalRow(metric);
  if (!goal.access.reads) return null;
  return (
    <View testID={GOAL_MARK[metric]}>
      <Group>
        <Row
          size="base"
          title={goal.label}
          value={goal.value ?? null}
          onOpen={() =>
            open(
              settingsPageRoute(
                { id: "points-and-hours" },
                { view: goalView(metric) },
              ),
            )
          }
        />
      </Group>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[3] },
});

/**
 * A tab's Tools, each row drawn only for a viewer who has the tool, as web's
 * page draws them: rows are siblings, so the group rules a line between them.
 */
function PointsTools() {
  if (!usePointsToolShown("ledger")) return null;
  return (
    <View>
      <SectionHeader title={FEATURE_PAGE_WORDS.sections.tools} />
      <Group>
        <PointsLedgerRow />
      </Group>
    </View>
  );
}

/** Hours' Tools: who owes study hours, then the approver's service hours. */
function HoursTools() {
  const study = usePointsToolShown("study-hours");
  const service = usePointsToolShown("service-history");
  if (!study && !service) return null;
  return (
    <View>
      <SectionHeader title={FEATURE_PAGE_WORDS.sections.tools} />
      <Group>
        {study ? <StudyHoursRow /> : null}
        {service ? <ServiceReviewRow /> : null}
        {service ? <ServiceHistoryRow /> : null}
      </Group>
    </View>
  );
}
