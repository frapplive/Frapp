import {
  CHAPTER_LOGS_PERMISSIONS,
  SEMESTER_ROLLOVER_PERMISSIONS,
  can,
  canAll,
  canAny,
  isBetaOffModule,
} from "@repo/validation";
import { isModuleSettingsTab } from "@repo/hooks/module-settings";
import {
  CHAT_SETTINGS_PATH,
  DISCORD_IMPORT_SETTINGS_PATH,
  HOURS_SETTINGS_PATH,
  POINTS_SETTINGS_PATH,
  REPORTS_SETTINGS_PATH,
  STUDY_ZONES_SETTINGS_PATH,
} from "@/lib/settings/settings-paths";

/**
 * Who Settings is for, and what each viewer finds in it.
 *
 * Settings is the one door to officer setup and officer tools (#2946). The
 * sidebar used to carry a six-row Admin group (Roles, Study Zones, Reports,
 * Chat Admin, Discord Import, Settings). That group is what pushed an admin's
 * nav past a 768px window, so it folded into Chapter settings. Roles was
 * already a Settings tab. The other four kept full-width pages of their own
 * until #3837: each now opens inside its module's page in Chapter settings
 * (`page`), so the rail stays on screen and chat does not come back beside it
 * (Paul, 2026-11-12: "I want to phase those out").
 *
 * The member menu's "Chapter settings" item (`account-menu.tsx`, the one
 * door since 2026-11-19, on the chapter menu until #5946), the Settings rail and the page's "nothing here for you" state
 * all read this module, so the question "can this viewer open something in
 * Settings?" has one answer. The rules are owned by
 * `spec/behavior/settings/README.md` § Who sees what.
 */

/** Officer tools, each inside the module page of Chapter settings it belongs to. */
export type SettingsTool = {
  id: string;
  label: string;
  /** Shown on its row, and where a viewer's Settings holds tools and no setup tabs. */
  description: string;
  /** Where the tool opens: always a Chapter settings address (`settings-paths.ts`). */
  href: string;
  permission: string;
  /** `enabled_modules` key; the tool hides when the chapter switches it off. */
  module?: string;
  /** The module page in Chapter settings that holds it (`?tab=`). */
  page: string;
  /**
   * What the tool's row on its module page says, where its own name would
   * repeat the page's (Study zones' Zones). The row opens the tool in place of
   * the page (`?page=<id>`, #6030), with a way back.
   */
  rowLabel?: string;
};

export const SETTINGS_TOOLS: readonly SettingsTool[] = [
  {
    id: "chat-admin",
    label: "Chat admin",
    description:
      "Create, edit and delete channels, manage categories and pins, and work the report queue.",
    href: CHAT_SETTINGS_PATH,
    permission: "channels:manage",
    page: "chat",
  },
  {
    // `channels:manage`, like Chat admin: an import creates channels, writes
    // history into them, and can delete all of it again.
    id: "discord-import",
    label: "Discord import",
    description: "Bring a Discord server's history in as a read-only archive.",
    href: DISCORD_IMPORT_SETTINGS_PATH,
    permission: "channels:manage",
    page: "chat",
  },
  {
    // The chapter's points ledger, with Adjust points for a role that may
    // (#5950). The Points page's Audit section and Adjust button until then.
    id: "points-ledger",
    label: "Points ledger",
    description:
      "Every points transaction in the chapter, flagged adjustments, and Adjust points.",
    href: POINTS_SETTINGS_PATH,
    permission: "points:view_all",
    page: "points",
    module: "points",
  },
  {
    // The chapter's reviewed service entries (#5950). The Service hours
    // page's Chapter history until then; pending ones are reviewed in
    // Activity.
    id: "service-history",
    label: "Service history",
    description: "Every member's approved and rejected service entries.",
    href: HOURS_SETTINGS_PATH,
    permission: "service:approve",
    page: "hours",
    module: "hours",
  },
  {
    id: "study-zones",
    label: "Study zones",
    description: "Draw study areas and set their reward rates.",
    href: STUDY_ZONES_SETTINGS_PATH,
    permission: "geofences:manage",
    page: "geofences",
    module: "geofences",
    rowLabel: "Zones",
  },
  {
    id: "reports",
    label: "Reports",
    description: "Export attendance, points, roster and service data.",
    href: REPORTS_SETTINGS_PATH,
    permission: "reports:export",
    page: "reports",
    module: "reports",
    rowLabel: "Export a report",
  },
];

/**
 * The chapter setup tabs read or write chapter config, and
 * `GET /chapters/:id/config` is guarded by `chapter-config:view` at class level
 * (`chapter-config.controller.ts`), so even its PATCH needs `view`. A custom
 * role holding `chapter-config:manage` alone can use none of them, and gets no
 * door to them (`spec/behavior/rbac.md`).
 */
const CHAPTER_CONFIG_VIEW = "chapter-config:view";

/**
 * Tabs a holder of something other than `chapter-config:view` can still use,
 * by holding every grant listed. The Roles tab needs no config read
 * (`customization.md` § Roles Tab). The Semester tab's rollover card is the
 * only web surface for a rollover, which takes `members:view` as well as
 * `semester:rollover` (`SEMESTER_ROLLOVER_PERMISSIONS`); a custom role
 * holding `semester:rollover` alone would get a tab whose card it can't see.
 */
const TAB_EXTRA_PERMISSIONS: Readonly<Record<string, readonly string[]>> = {
  roles: ["roles:manage"],
  semester: SEMESTER_ROLLOVER_PERMISSIONS,
};

/**
 * Tabs that read no chapter config at all, so `chapter-config:view` is not a
 * way in. The pledge class tab reads `GET /v1/pledge-classes` and writes with
 * `members:order` (#6529; `spec/behavior/members.md` § Pledge class and order
 * number); a config viewer without it could change nothing there.
 */
const TAB_ONLY_PERMISSIONS: Readonly<Record<string, readonly string[]>> = {
  classes: ["members:order"],
  /*
   * Plan and billing (#3827) reads `GET /v1/billing/status` and the invoice
   * list, both `billing:view`, and no chapter config. It is the gate the
   * sidebar's Billing row used, so whoever reached billing before still does,
   * and the member menu's Chapter settings item admits a treasurer who holds
   * only this. Plan actions stay behind `billing:manage` inside the section.
   */
  billing: ["billing:view"],
};

/**
 * Whether a Settings tab shows for this viewer.
 *
 * False while `permissions` is unresolved, like the nav (#3854): a tab is drawn
 * only once the viewer's grants are known to include it. Every tab reads
 * or writes chapter config and needs `chapter-config:view`, except the ones in
 * `TAB_EXTRA_PERMISSIONS` (another way in) and `TAB_ONLY_PERMISSIONS` (the
 * only way in). Hiding a tab from a viewer who could only have seen
 * it fail to load removes nothing they could use.
 */
export function isSettingsTabVisible(
  tab: string,
  permissions: readonly string[] | null | undefined,
  isModuleEnabled?: (moduleKey: string) => boolean,
): boolean {
  // A module that is off for every chapter in the beta has no page.
  if (isModuleSettingsTab(tab) && isBetaOffModule(tab)) return false;
  if (permissions === undefined || permissions === null) return false;
  /*
    A module page (#4073) reads chapter config for its switch and rules, so a
    config viewer gets every one. A viewer who holds only a tool, such as a
    treasurer with `reports:export`, gets the page that tool lives on, and
    only while the tool shows: the page is where they reach it now.
  */
  if (isModuleSettingsTab(tab)) {
    return (
      can(CHAPTER_CONFIG_VIEW, permissions) ||
      visibleSettingsTools(permissions, isModuleEnabled).some(
        (tool) => tool.page === tab,
      )
    );
  }
  /*
    Logs (Paul, 2026-11-21) reads `GET /v1/audit-log`, which takes both
    `chapter-config:view` and `members:view`: entries name who removed whom.
  */
  if (tab === "logs") {
    return canAll(CHAPTER_LOGS_PERMISSIONS, permissions);
  }
  const only = TAB_ONLY_PERMISSIONS[tab];
  if (only) return canAny(only, permissions);
  const extra = TAB_EXTRA_PERMISSIONS[tab];
  return (
    can(CHAPTER_CONFIG_VIEW, permissions) ||
    (extra !== undefined && canAll(extra, permissions))
  );
}

/**
 * The tools this viewer holds, in rail order. Module gating follows the nav:
 * `isModuleEnabled` undefined means "not resolved yet, do not gate".
 */
export function visibleSettingsTools(
  permissions: readonly string[] | null | undefined,
  isModuleEnabled?: (moduleKey: string) => boolean,
): SettingsTool[] {
  // None while permissions are unresolved, like the tabs (#3854).
  if (permissions === undefined || permissions === null) return [];
  return SETTINGS_TOOLS.filter((tool) => {
    if (!can(tool.permission, permissions)) return false;
    if (tool.module && isModuleEnabled && !isModuleEnabled(tool.module)) {
      return false;
    }
    return true;
  });
}

/**
 * Whether Settings holds anything for this viewer: a tab, or a tool whose
 * module is on. The member menu's "Chapter settings" item asks this, so it
 * never opens onto an empty page. A treasurer whose only tool is Reports loses
 * the link when the chapter switches Reports off, the same way the Reports row
 * used to hide (#2946).
 *
 * False while permissions are `undefined` (in flight, or failed online): a
 * door is drawn only once the viewer's grants are known to open it (#3854), as
 * the nav's gated rows wait. True for `null`, a read the offline dashboard
 * cannot run (`useNavPermissions`), where the door shows and the page states
 * the outage.
 */
export function hasSettingsDestination(
  permissions: readonly string[] | null | undefined,
  isModuleEnabled?: (moduleKey: string) => boolean,
): boolean {
  if (permissions === undefined) return false;
  if (permissions === null) return true;
  const anyTab =
    canAny(
      [CHAPTER_CONFIG_VIEW, ...Object.values(TAB_ONLY_PERMISSIONS).flat()],
      permissions,
    ) ||
    Object.values(TAB_EXTRA_PERMISSIONS).some((extra) =>
      canAll(extra, permissions),
    );
  return (
    anyTab || visibleSettingsTools(permissions, isModuleEnabled).length > 0
  );
}
