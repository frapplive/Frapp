import { MODULE_CATALOG } from "@repo/org-archetypes";
import {
  GOAL_TARGET_MAX,
  PERMISSION_REGISTRY,
  RETIRED_PERMISSIONS,
  type GoalMetric,
  type PermissionDefinition,
} from "@repo/validation";
import type { TierRow, TieredRole } from "./role-tiers";

/*
 * A module page of Chapter settings in the settings-rows shape (#6030): the
 * values its rows show and the pages those rows open. Pure, with no React and
 * no request, so web and the phone read the same words
 * (`@repo/hooks/module-settings`).
 */

/**
 * Who holds a permission, as a module page answers it: the tiers that have
 * it, then each role that has it where its tier doesn't (outside the tiers,
 * or set apart from its tier), which is the same rule the role's own page
 * marks. The President's wildcard role is never listed: the page says once
 * that the President can do everything.
 *
 * `tierHas` and `roleHas` are the caller's reads, so a switch flipped a
 * moment ago (the toggles' optimistic overlay) shows in the value at once.
 */
export function whoCanHolders(
  permission: string,
  tiers: readonly TierRow[],
  roles: readonly TieredRole[],
  tierHas: (tier: TierRow, permission: string) => boolean,
  roleHas: (role: TieredRole, permission: string) => boolean,
): { tiers: TierRow[]; roles: TieredRole[] } {
  const holdingTiers = tiers.filter((tier) => tierHas(tier, permission));
  const holdingRoles = roles.filter((role) => {
    if (!roleHas(role, permission)) return false;
    const tier = tiers.find((candidate) => candidate.id === role.tier_id);
    return !tier || !tierHas(tier, permission);
  });
  return { tiers: holdingTiers, roles: holdingRoles };
}

/** What a Permissions row says when no tier or role holds the permission. */
export const ONLY_THE_PRESIDENT = "Only the President";

/**
 * A Permissions row's value: the holders' names, tiers first, as many as read in
 * a glance ("Exec board, Officers and chairs and 2 more"), or "Only the
 * President". The page the row opens lists every one.
 */
export function whoCanSummary(names: readonly string[], shown = 2): string {
  if (names.length === 0) return ONLY_THE_PRESIDENT;
  if (names.length <= shown) return names.join(", ");
  return `${names.slice(0, shown).join(", ")} and ${names.length - shown} more`;
}

/** The goal as a member is held to it, in the unit its row is typed in. */
const GOAL_UNIT: Record<
  GoalMetric,
  { per: number; one: string; many: string }
> = {
  points: { per: 1, one: "point", many: "points" },
  service: { per: 60, one: "hour", many: "hours" },
};

/** Points are stored as points; hours as minutes, typed as whole hours. */
export function goalPerUnit(metric: GoalMetric): number {
  return GOAL_UNIT[metric].per;
}

/** A goal as typed: points as points, hours as whole hours; `null` is none. */
export function goalToTyped(
  metric: GoalMetric,
  stored: number | null,
): number | null {
  return stored === null ? null : Math.round(stored / goalPerUnit(metric));
}

/** A typed goal as the API stores it: hours go back to minutes. */
export function goalToStored(
  metric: GoalMetric,
  typed: number | null,
): number | null {
  return typed === null ? null : typed * goalPerUnit(metric);
}

/** The largest goal that can be typed, in the unit its row is typed in. */
export function goalTypedMax(metric: GoalMetric): number {
  return Math.floor(GOAL_TARGET_MAX[metric] / goalPerUnit(metric));
}

/**
 * The modules that have a page in Chapter settings (#4073), in rail order,
 * on web and the phone alike (#6030): web's rail and the phone's Modules group
 * list the same rows in the same order and words.
 *
 * Each one is a row in the Modules group and opens one page: the
 * switch, the rules the chapter can really set, who can do what, and the
 * module's officer tool. The order is how often a chapter reaches for each,
 * not the catalog's order: chat and events first, recruitment last. Dues has
 * no page while it has no front end (Paul, 2026-12-14, #7928).
 *
 * Not every `MODULE_CATALOG` entry is here. Members, the audit log and
 * Chapter settings itself are the chapter, not a module you switch; Billing
 * is Plan and billing. The catalog's prototype extras (Academics, Risk
 * Management, Lines and the rest) have no product behind them, so the
 * Modules tab's switches for them saved a value nothing read (#1760) and
 * they get no page.
 */
export type ModuleSettings = {
  /** `enabled_modules` key, and the rail row's `?tab=` value. */
  key: string;
  label: string;
  /** One line under the page title: what the module is for a member. */
  description: string;
  /** Free modules are always on; the switch is drawn locked. */
  alwaysOn: boolean;
  tier: "free" | "paid";
};

/**
 * A module page's own words. Its name is the catalog's (`MODULE_CATALOG`),
 * the one the plan table, the composer and the plus menu also show, so the
 * two can't drift apart (#6031).
 */
type ModuleCopy = Pick<ModuleSettings, "key" | "description">;

const MODULE_COPY: readonly ModuleCopy[] = [
  {
    key: "chat",
    description: "Channels and direct messages for the whole chapter.",
  },
  {
    key: "announcements",
    description: "Officer posts that reach every member, with a push.",
  },
  {
    key: "events",
    description:
      "The chapter calendar, RSVPs, required attendance and check-in.",
  },
  {
    key: "points",
    description:
      "The points ledger and standings: points from events, service and officers.",
  },
  {
    key: "hours",
    description:
      "Members log service and study hours; officers approve service for points.",
  },
  {
    key: "tasks",
    description: "Assign work to members and confirm it's done.",
  },
  {
    key: "polls",
    description: "Quick votes posted in a channel.",
  },
  {
    key: "meetings",
    description:
      "Minutes for chapter, exec and committee meetings, posted to the members each meeting invites.",
  },
  {
    key: "documents",
    description: "The chapter's files: bylaws, minutes, forms.",
  },
  {
    key: "backwork",
    description: "The chapter's library of past coursework.",
  },
  {
    key: "reports",
    description: "Exports of attendance, points, roster and service.",
  },
  {
    key: "rush",
    description: "Prospects, notes, votes and bids during recruitment.",
  },
];

/** Every module with a page, in rail order, catalog tier attached. */
export const MODULE_SETTINGS: readonly ModuleSettings[] = MODULE_COPY.flatMap(
  (copy) => {
    const entry = MODULE_CATALOG.find((m) => m.key === copy.key);
    if (!entry) return [];
    return [
      {
        ...copy,
        label: entry.label,
        alwaysOn: entry.alwaysOn,
        tier: entry.tier === "paid" ? "paid" : "free",
      },
    ];
  },
);

const MODULE_SETTINGS_BY_KEY: ReadonlyMap<string, ModuleSettings> = new Map(
  MODULE_SETTINGS.map((module) => [module.key, module]),
);

export function moduleSettingsFor(key: string): ModuleSettings | undefined {
  return MODULE_SETTINGS_BY_KEY.get(key);
}

/**
 * The permissions that belong to a module, from the permission registry the
 * Roles page reads (#4069), so "who can" on a module page and the Roles page
 * name the same things in the same words. The retired ones
 * (`RETIRED_PERMISSIONS`, #5728) are left out, as the Roles page leaves them.
 */
export function modulePermissions(
  moduleKey: string,
): readonly PermissionDefinition[] {
  return PERMISSION_REGISTRY.filter(
    (entry) =>
      entry.module === moduleKey && !RETIRED_PERMISSIONS.has(entry.permission),
  );
}
