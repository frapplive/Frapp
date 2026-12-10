"use client";

import { useRef, useState } from "react";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import {
  ADJUSTMENT_RATE_LIMIT_MAX,
  CHAPTER_POINTS_CONFIG_DEFAULTS,
  GOAL_METRIC_COPY,
  GOAL_PAGE_COPY,
  GOAL_ROLE_LIMIT,
  GOALS_FOOTNOTE,
  POINTS_ADJUSTMENT_MAX,
  POINTS_RULES_COPY,
  ROLE_CANT_CHANGE_THESE,
  SERVICE_MINUTES_PER_POINT_DEFAULT,
  SERVICE_RULES_COPY,
  can,
  goalRoleHint,
  readBoundedNumber,
  servicePointsForDuration,
  type GoalMetric,
  type PatchChapterConfig,
} from "@repo/validation";
import {
  useChapterGoals,
  useSetChapterGoals,
  type GoalSet,
} from "./chapter-goals";
import { toRoleOptions, type RoleOption } from "./chapter-roles";
import { errorCopy } from "./error-copy";
import { goalToStored, goalToTyped, goalTypedMax } from "./module-settings";
import type { SettingsPageView, SettingsTabId } from "./settings-search";
import { useCurrentChapter } from "./use-chapters";
import {
  useOrgConfig,
  usePatchOrgConfig,
  type OrgConfig,
} from "./use-org-config";
import { useRoles } from "./use-roles";
import { useMyPermissions } from "./use-user";

/**
 * Settings › Chapter › Points and hours (3F9, #7451; R12Chapter): three tabs,
 * Points, Service hours and Study hours, each with its module's switch, then
 * Rules and Goal. Web's `apps/web/frapp/settings/points-page.tsx` and the
 * phone's `apps/mobile/frapp/settings/points-screen.tsx` both draw this
 * model, so the two say the same words in the same order.
 *
 * What moved here, unchanged in what it stores: today's module pages'
 * Rules (`module-rules.tsx` on both apps: the two anti-fraud limits in
 * `chapter_points_config`, the point rate in `chapter_service_config`, the
 * proof switch `wf_hours_receipt`) and Goals (`module-goals.tsx`: everyone's
 * goal and any role's own, `PUT /v1/goals/:metric`). Every number saves on
 * its own when its field is left (rulebook § 9), and the page names points
 * in the chapter's own word (#6531).
 */

// ── The chapter's word for points ─────────────────────────────────────────

/** What the chapter calls one point and many (#6531): "point", "points". */
export type PointsTerm = { point: string; points: string };

/** The chapter's points term from its member view, the default until read. */
export function pointsTermOf(
  chapter: Parameters<typeof memberViewVocabulary>[0],
): PointsTerm {
  const words = memberViewVocabulary(chapter);
  return { point: vocab("point", words), points: vocab("points", words) };
}

/** The chapter's points term, read from the member view any member can read. */
export function usePointsTerm(): PointsTerm {
  return pointsTermOf(useCurrentChapter().data);
}

function capitalized(word: string): string {
  return word ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/** "1 merit", "120 merits". */
export function pointsCount(count: number, term: PointsTerm): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? term.point : term.points}`;
}

/** "6 hours", "1 hour", "1.5 hours". */
function hoursWord(hours: number): string {
  const shown = Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
  return `${shown} ${hours === 1 ? "hour" : "hours"}`;
}

// ── Words ─────────────────────────────────────────────────────────────────

/** The page's words, the same on web and the phone. */
export const POINTS_HOURS_WORDS = {
  /** Points › Rules. */
  adjustmentsLabel: POINTS_RULES_COPY.rate.label,
  adjustmentsHint: POINTS_RULES_COPY.rate.hint,
  flagLabel: (term: PointsTerm) =>
    `Flag adjustments of this many ${term.points} or more`,
  flagHint: POINTS_RULES_COPY.flag.hint,
  pointsLead: (term: PointsTerm) =>
    `Limits on ${term.points} added or taken by hand; ${term.points} from events, tasks and service aren't limited.`,
  limitsFailed: "Couldn't save the limit.",
  /** Service hours › Rules. */
  rateLabel: (term: PointsTerm) => `Minutes of service per ${term.point}`,
  /** The rate's example, worked for a real member (today's line). */
  rateLine: (minutesPerPoint: number, term: PointsTerm) => {
    const shift = servicePointsForDuration(180, minutesPerPoint);
    return `A 3-hour shift earns ${pointsCount(shift, term)}, and 10 ${term.points} take ${hoursWord((10 * minutesPerPoint) / 60)}. Entries already approved keep theirs.`;
  },
  rateFailed: "Couldn't save the rate.",
  proofLabel: SERVICE_RULES_COPY.proof.label,
  proofHint: SERVICE_RULES_COPY.proof.hint,
  proofFailed: (on: boolean) =>
    `Couldn't make proof ${on ? "required" : "optional"}. Try again in a moment.`,
  /** Under a section's rows: logged, and the role's line. */
  logged: "Changes are recorded in Logs.",
  cantChange: ROLE_CANT_CHANGE_THESE,
  rulesFailed: "Couldn't load the rules.",
  /** Goal. */
  goalLabel: (metric: GoalMetric, term: PointsTerm) =>
    metric === "points"
      ? `${capitalized(term.points)} goal`
      : GOAL_METRIC_COPY[metric].label,
  goalUnit: (metric: GoalMetric, term: PointsTerm) =>
    metric === "points" ? term.points : GOAL_METRIC_COPY[metric].suffix,
  goalLine: GOAL_PAGE_COPY.hint,
  goalFootnote: GOALS_FOOTNOTE,
  everyone: "Everyone",
  /** A goal field's name: who it holds, and its unit. */
  goalField: (who: string, unit: string) => `${who} (${unit})`,
  noGoal: "No goal",
  roleHint: goalRoleHint,
  addRole: GOAL_PAGE_COPY.addRole,
  findRole: GOAL_PAGE_COPY.findRole,
  removedRole: GOAL_PAGE_COPY.removedRole,
  removeRole: (name: string, goal: string) =>
    `Remove ${name}'s own ${goal.toLowerCase()}`,
  goalFailed: (goal: string) => `Couldn't save the ${goal.toLowerCase()}.`,
  goalsFailed: "Couldn't load the goals.",
  offline: "You're offline. Changes wait until you're back.",
} as const;

/** Rules' footnote: the module's lead, that it's logged, and the role's line. */
export function rulesFootnote(canManage: boolean, lead?: string): string {
  const said = lead
    ? `${lead} ${POINTS_HOURS_WORDS.logged}`
    : POINTS_HOURS_WORDS.logged;
  return canManage ? said : `${said} ${POINTS_HOURS_WORDS.cantChange}`;
}

// ── Tabs, goals and views ─────────────────────────────────────────────────

/** Each tab's goal: Points' points, Service's service, Study's study. */
export const TAB_GOAL: Readonly<Partial<Record<SettingsTabId, GoalMetric>>> = {
  points: "points",
  service: "service",
  study: "study",
};

/** The `?view=` a goal opens as: `goal-points`. */
export function goalView(metric: GoalMetric): SettingsPageView {
  return `goal-${metric}` as SettingsPageView;
}

/** The goal a `?view=` opens, or `null` for any other view. */
export function goalOfView(view: string | null | undefined): GoalMetric | null {
  if (view === "goal-points") return "points";
  if (view === "goal-service") return "service";
  if (view === "goal-study") return "study";
  return null;
}

/**
 * A goal row's value: "No goal", "120 merits", "4 hours a week", and how
 * many roles differ ("20 hours, 2 roles differ"), in the chapter's word.
 */
export function goalValue(
  metric: GoalMetric,
  goal: { everyone: number | null; roles: readonly unknown[] } | undefined,
  term: PointsTerm,
): string {
  const differ = goal?.roles.length ?? 0;
  const typed = goalToTyped(metric, goal?.everyone ?? null);
  let base: string = POINTS_HOURS_WORDS.noGoal;
  if (typed !== null) {
    if (metric === "points") base = pointsCount(typed, term);
    else {
      const amount = typed.toLocaleString("en-US");
      base =
        metric === "service"
          ? `${amount} ${typed === 1 ? "hour" : "hours"}`
          : `${amount} ${typed === 1 ? "hour a week" : "hours a week"}`;
    }
  }
  if (differ === 0) return base;
  return `${base}, ${differ} ${differ === 1 ? "role differs" : "roles differ"}`;
}

// ── Numbers as typed ──────────────────────────────────────────────────────

/** Only digits stand in a number field. */
export function acceptsDigits(next: string): boolean {
  return /^\d*$/.test(next);
}

/** What is wrong with a typed rule, or `null` when it can be sent. */
export function ruleProblem(
  draft: string,
  min: number,
  max: number,
): string | null {
  const read = readBoundedNumber(draft, min, max);
  return "error" in read ? read.error : null;
}

/** What is wrong with a typed goal (empty is no goal), or `null`. */
export function goalProblem(metric: GoalMetric, draft: string): string | null {
  if (draft.trim() === "") return null;
  return ruleProblem(draft, 1, goalTypedMax(metric));
}

/** A typed goal as a number, `null` for none. */
export function typedGoal(draft: string): number | null {
  const trimmed = draft.trim();
  return trimmed === "" ? null : Number(trimmed);
}

/** A stored goal as the field shows it: whole hours, "" for none. */
export function goalText(metric: GoalMetric, stored: number | null): string {
  const typed = goalToTyped(metric, stored);
  return typed === null ? "" : String(typed);
}

/** The bounds each rule is typed within, as today's pages check them. */
export const RULE_BOUNDS = {
  adjustments: { min: 1, max: ADJUSTMENT_RATE_LIMIT_MAX },
  flag: { min: 1, max: POINTS_ADJUSTMENT_MAX },
  rate: { min: 1, max: POINTS_ADJUSTMENT_MAX },
} as const;

// ── Rules ─────────────────────────────────────────────────────────────────

/** The rules as stored, with today's defaults where a chapter has no row. */
export function rulesOf(config: OrgConfig | undefined) {
  const points = config?.points ?? CHAPTER_POINTS_CONFIG_DEFAULTS;
  const workflows = config?.workflows ?? [];
  const proof = workflows.find((wf) => wf.key === "wf_hours_receipt");
  return {
    adjustments: points.adjustment_rate_limit_per_hour,
    flag: points.anomaly_threshold,
    rate:
      config?.service?.minutes_per_point ?? SERVICE_MINUTES_PER_POINT_DEFAULT,
    /** `null` where the chapter has no proof workflow, as today's pages hide it. */
    proof: proof ? proof.enabled === true : null,
  };
}

export type PointsRules = ReturnType<typeof rulesOf>;

/** The PATCH for one limit: both are sent, as today's pages send them. */
export function limitsPatch(
  rules: PointsRules,
  key: "adjustments" | "flag",
  value: number,
): PatchChapterConfig {
  return {
    points: {
      adjustment_rate_limit_per_hour:
        key === "adjustments" ? value : rules.adjustments,
      anomaly_threshold: key === "flag" ? value : rules.flag,
    },
  };
}

export function ratePatch(value: number): PatchChapterConfig {
  return { service: { minutes_per_point: value } };
}

export function proofPatch(enabled: boolean): PatchChapterConfig {
  return { workflows: [{ key: "wf_hours_receipt", enabled }] };
}

/**
 * Who reads the rules and goals (`chapter-config:view`, as the config and
 * goals reads take it), who changes them (`chapter-config:manage`), and who
 * reads the roles a role's own goal names (`members:view`, `GET /v1/roles`).
 */
export function pointsHoursAccess(
  permissions: readonly string[] | null | undefined,
): { reads: boolean; manages: boolean; roles: boolean } {
  const granted = permissions ?? [];
  return {
    reads: can("chapter-config:view", granted),
    manages: can("chapter-config:manage", granted),
    roles: can("members:view", granted),
  };
}

function usePointsHoursAccess() {
  const granted = useMyPermissions().data?.permissions;
  return pointsHoursAccess(granted as string[] | undefined);
}

/**
 * The tab's Rules: the config as read, and a save per rule that resolves
 * `true` once stored or the words of the failure (the field says it). The
 * config PATCH is optimistic and puts the stored value back on a refusal.
 */
export function usePointsHoursRules() {
  const access = usePointsHoursAccess();
  const term = usePointsTerm();
  const query = useOrgConfig({ enabled: access.reads });
  const patch = usePatchOrgConfig();
  const rules = rulesOf(query.data);
  const send = async (
    diff: PatchChapterConfig,
    failed: string,
  ): Promise<true | string> => {
    try {
      await patch.mutateAsync(diff);
      return true;
    } catch (error) {
      return errorCopy(error, failed);
    }
  };
  return {
    access,
    term,
    query,
    rules,
    pending: patch.isPending,
    saveLimit: (key: "adjustments" | "flag", value: number) =>
      send(limitsPatch(rules, key, value), POINTS_HOURS_WORDS.limitsFailed),
    saveRate: (value: number) =>
      send(ratePatch(value), POINTS_HOURS_WORDS.rateFailed),
    /** The switch is the confirmation; a failure's words come back. */
    saveProof: (enabled: boolean) =>
      send(proofPatch(enabled), POINTS_HOURS_WORDS.proofFailed(enabled)),
  };
}

// ── Goals ─────────────────────────────────────────────────────────────────

/** The goal with everyone's target changed. */
export function goalWithEveryone(
  metric: GoalMetric,
  typed: number | null,
): (current: GoalSet) => GoalSet {
  return (current) => ({
    everyone: goalToStored(metric, typed),
    roles: current.roles,
  });
}

/** The goal with one role's own target set (added where it had none). */
export function goalWithRole(
  metric: GoalMetric,
  roleId: string,
  typed: number | null,
): (current: GoalSet) => GoalSet {
  const target = goalToStored(metric, typed);
  return (current) => ({
    everyone: current.everyone,
    roles: current.roles.some((goal) => goal.role_id === roleId)
      ? current.roles.map((goal) =>
          goal.role_id === roleId ? { role_id: roleId, target } : goal,
        )
      : [...current.roles, { role_id: roleId, target }],
  });
}

/** The goal with one role's own target taken off. */
export function goalWithoutRole(roleId: string): (current: GoalSet) => GoalSet {
  return (current) => ({
    everyone: current.everyone,
    roles: current.roles.filter((goal) => goal.role_id !== roleId),
  });
}

/** One role's row on a goal: its name, and its target as typed. */
export type GoalRoleRow = {
  roleId: string;
  name: string;
  text: string;
  /** Added here, not yet saved: removing it sends nothing. */
  unsaved: boolean;
};

/**
 * A goal's role rows, saved ones first then those added here and not yet
 * given a number, and the roles that could still be added.
 */
export function goalRoleRows(
  metric: GoalMetric,
  saved: GoalSet,
  added: readonly string[],
  roles: readonly RoleOption[],
): { rows: GoalRoleRow[]; unset: RoleOption[]; full: boolean } {
  const nameOf = new Map(roles.map((role) => [role.id, role.name]));
  const savedIds = saved.roles.map((goal) => goal.role_id);
  const rows: GoalRoleRow[] = [
    ...saved.roles.map((goal) => ({
      roleId: goal.role_id,
      name: nameOf.get(goal.role_id) ?? POINTS_HOURS_WORDS.removedRole,
      text: goalText(metric, goal.target),
      unsaved: false,
    })),
    ...added
      .filter((id) => !savedIds.includes(id))
      .map((id) => ({
        roleId: id,
        name: nameOf.get(id) ?? POINTS_HOURS_WORDS.removedRole,
        text: "",
        unsaved: true,
      })),
  ];
  const ids = new Set(rows.map((row) => row.roleId));
  return {
    rows,
    unset: roles.filter((role) => !ids.has(role.id)),
    full: rows.length >= GOAL_ROLE_LIMIT,
  };
}

/** The tab's Goal row: its value, once the goals are read. */
export function useGoalRow(metric: GoalMetric) {
  const access = usePointsHoursAccess();
  const term = usePointsTerm();
  const goals = useChapterGoals({ enabled: access.reads });
  return {
    access,
    label: POINTS_HOURS_WORDS.goalLabel(metric, term),
    value: goals.data ? goalValue(metric, goals.data[metric], term) : null,
    failed: goals.isError,
  };
}

/**
 * One goal's view: everyone's target and each role's own. Every field sends
 * the whole goal (`PUT /v1/goals/:metric`), so saves run one at a time, each
 * on top of what the one before it sent: two built on the same read would
 * undo each other (today's phone page's rule). A role's own goal needs the
 * roles (`members:view`); without it the roles set apart are kept as they
 * are and none is shown.
 */
export function useGoalSettings(metric: GoalMetric) {
  const access = usePointsHoursAccess();
  const term = usePointsTerm();
  const goals = useChapterGoals({ enabled: access.reads });
  const roles = useRoles({ enabled: access.reads && access.roles });
  const save = useSetChapterGoals(metric);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const lastSent = useRef<GoalSet | null>(null);
  const out = useRef(0);
  const [added, setAdded] = useState<readonly string[]>([]);
  const label = POINTS_HOURS_WORDS.goalLabel(metric, term);

  const saved: GoalSet | undefined = goals.data?.[metric];
  const roleOptions =
    access.roles && roles.data ? toRoleOptions(roles.data) : [];
  const shown = saved
    ? goalRoleRows(metric, saved, added, roleOptions)
    : { rows: [], unset: [], full: false };

  function update(
    change: (current: GoalSet) => GoalSet,
  ): Promise<true | string> {
    const read = saved;
    if (!read) return Promise.resolve(POINTS_HOURS_WORDS.goalFailed(label));
    out.current += 1;
    const run = chain.current.then(async () => {
      const next = change(lastSent.current ?? read);
      await save.mutateAsync(next);
      lastSent.current = next;
    });
    const settled = run.finally(() => {
      out.current -= 1;
      if (out.current === 0) lastSent.current = null;
    });
    chain.current = settled.catch(() => undefined);
    return settled.then(
      () => true as const,
      (error: unknown) =>
        errorCopy(error, POINTS_HOURS_WORDS.goalFailed(label)),
    );
  }

  return {
    access,
    term,
    label,
    unit: POINTS_HOURS_WORDS.goalUnit(metric, term),
    goals,
    roles,
    /** The roles are read only where they can be. */
    loading: !goals.data || (access.roles && !roles.data && !roles.isError),
    failed: goals.isError || (access.roles && roles.isError),
    everyone: saved ? goalText(metric, saved.everyone) : "",
    ...shown,
    /** Whether a role's own goal can be added: who can change it, and room. */
    canAdd:
      access.manages && access.roles && !shown.full && shown.unset.length > 0,
    retry: () => {
      void goals.refetch();
      if (access.roles) void roles.refetch();
    },
    saveEveryone: (draft: string) =>
      update(goalWithEveryone(metric, typedGoal(draft))),
    saveRole: (roleId: string, draft: string) =>
      update(goalWithRole(metric, roleId, typedGoal(draft))),
    addRole: (roleId: string) =>
      setAdded((prev) => (prev.includes(roleId) ? prev : [...prev, roleId])),
    removeRole: (row: GoalRoleRow): Promise<true | string> => {
      setAdded((prev) => prev.filter((id) => id !== row.roleId));
      if (row.unsaved) return Promise.resolve(true);
      return update(goalWithoutRole(row.roleId));
    },
  };
}

export type GoalSettings = ReturnType<typeof useGoalSettings>;
