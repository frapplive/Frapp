import {
  BASE_ROLE_SYSTEM_KEYS,
  compareRolesByRank,
  isBaseRole,
  isEveryoneRole,
  needsBaseRole,
  permissionLabel,
  tierPositionsOf,
  classYearLabel,
} from "@repo/validation";
import { matchesWordStarts, normalizeWords } from "./fuzzy-match";
import {
  assignsRole,
  isWildcardRole,
  memberStanding,
  permissionsNotHeldFor,
  tieredRoleAbilities,
  tieredRoleHues,
  type MemberStanding,
  type Reach,
  type TierRow,
  type TieredRole,
} from "./role-tiers";

/*
 * What a member's profile offers under "+ Add role" (Paul, 2026-11-19: roles
 * are set from the person, not only from the role's own page). One list on
 * both apps: the roles under their tiers, each a row the viewer ticks to give
 * or take away. Each tick saves at once. Manual groups, once beside them,
 * are gone (Paul, 2026-11-30, #6290): a role with no permissions does the
 * same job.
 *
 * Roles follow the rank rules (`role-tiers.ts`, #4071) so a row the API
 * would refuse is shown, disabled, with the reason, rather than hidden: a
 * chair sees the officer roles exist and why they can't hand them out. The
 * API stays the authority, and a refusal it sends still lands as a toast.
 */

/** Why a role row is shown but can't be ticked. */
export const ASSIGN_CAPTIONS = {
  presidency: "Changes with Transfer presidency",
  checking: "Checking what your role can give",
  ranksAbove: "Ranks at or above yours",
  outsideTiers: "Your role isn't in any tier",
  takesAwayAbove: "Would take away a base role ranked at or above yours",
  noRoles: "Your role can't give roles",
} as const;

/**
 * Why a role row can't be ticked when it carries permissions the viewer
 * lacks (#5730): the API refuses to give it, whoever it goes to. Names the
 * permission when there is one, so the officer knows what to ask for.
 */
export function permissionNotHeldCaption(missing: readonly string[]): string {
  if (missing.length === 1) {
    return `Gives “${permissionLabel(missing[0]!)}”, which your role doesn't have`;
  }
  return `Gives ${missing.length} permissions your role doesn't have`;
}

/**
 * The words both apps use when a role change from a member goes wrong, so
 * the web card and the phone sheet say the same.
 */
export const ASSIGN_COPY = {
  rolesFailed: "Couldn't save roles",
} as const;

export type AssignmentRow = {
  kind: "role";
  id: string;
  name: string;
  /**
   * Its colour: its own, or one derived so no two roles look alike
   * (`tieredRoleHues`, #6744). `null` only when the role isn't in the list.
   */
  color: string | null;
  /**
   * What it can do beyond what every member can ("Manages members, events
   * and tasks"; `roleAbilitiesLine`, #6744), the muted line under its name.
   * Its section heading already names its tier.
   */
  summary: string;
  /** Whether the member has it now. */
  held: boolean;
  /**
   * A base role (New Member, Actives, Alumni): one of a set the member holds
   * at most one of, so it is drawn as a radio, and picking it takes the
   * others away (`rolesAfterSave`).
   */
  exclusive?: boolean;
  /** Why it can't be ticked, or `null` when it can. */
  disabledReason: string | null;
};

export type AssignmentSection = {
  /** Stable key: `base`, a tier id, or `outside`. */
  key: string;
  title: string;
  rows: AssignmentRow[];
};

export type AssignmentInputs = {
  roles: readonly TieredRole[];
  tiers: readonly TierRow[];
  reach: Reach;
  canManageRoles: boolean;
  /** The member's role ids now. */
  heldRoleIds: readonly string[];
  /** The member's `users.id`, which the rank rules place them by. */
  userId: string;
  /** The chapter's plural word for roles outside the tiers' heading. */
  outsideTitle?: string;
  /** Search text; empty shows everything. */
  query?: string;
  /** Permissions the chapter can't see (`useIsPermissionHidden`), left unsaid. */
  isHidden?: (permission: string) => boolean;
};

function roleReason(
  role: TieredRole,
  inputs: AssignmentInputs,
  standing: MemberStanding,
): string | null {
  if (isWildcardRole(role)) return ASSIGN_CAPTIONS.presidency;
  if (!inputs.canManageRoles) return ASSIGN_CAPTIONS.noRoles;
  if (!inputs.reach.known) return ASSIGN_CAPTIONS.checking;
  if (standing === "out-of-reach") return ASSIGN_CAPTIONS.outsideTiers;
  if (!assignsRole(inputs.reach, role, inputs.tiers, standing)) {
    return ASSIGN_CAPTIONS.ranksAbove;
  }
  // Only giving checks the permissions: taking a role away hands out nothing.
  if (!inputs.heldRoleIds.includes(role.id)) {
    const missing = permissionsNotHeldFor(inputs.reach, role, inputs.roles);
    if (missing.length > 0) return permissionNotHeldCaption(missing);
  }
  return null;
}

/**
 * Where the rank rules place this member for the viewer (`memberStanding`):
 * on one ranked above them, only roles below the viewer's own (#5903).
 */
function standingOf(inputs: {
  reach: Reach;
  roles: readonly TieredRole[];
  tiers: readonly TierRow[];
  heldRoleIds: readonly string[];
  userId?: string;
}): MemberStanding {
  // Without the member's id the API decides, as before.
  if (inputs.userId === undefined) return "reachable";
  return memberStanding(
    inputs.reach,
    { userId: inputs.userId, roleIds: inputs.heldRoleIds },
    inputs.roles,
    inputs.tiers,
  );
}

/**
 * The "+ Add" list for one member: their base role first (New Member,
 * Actives, Alumni, one of which an officer gives each member; Paul,
 * 2026-11-21), then a section per tier (highest first) with its other roles,
 * then roles outside the tiers. The Everyone
 * role, which every member holds, is never a row. Sections a search empties
 * are left out.
 */
export function memberAssignmentSections(
  inputs: AssignmentInputs,
): AssignmentSection[] {
  // Every word typed matches the start of a word, ignoring case and accents,
  // as every other role search does (`fuzzy-match.ts`).
  const query = inputs.query ?? "";
  const searching = normalizeWords(query).length > 0;
  const matches = (name: string) =>
    !searching || matchesWordStarts(name, query);
  const held = new Set(inputs.heldRoleIds);
  const byOrder = (a: TieredRole, b: TieredRole) =>
    a.display_order - b.display_order || a.name.localeCompare(b.name);
  const assignable = inputs.roles.filter(
    (role) => !isEveryoneRole(role) && !isBaseRole(role) && matches(role.name),
  );
  // Where the member stands for the viewer, read once for every row.
  const standing = standingOf(inputs);
  const hues = tieredRoleHues(inputs.roles, inputs.tiers);
  const roleRow = (role: TieredRole): AssignmentRow => ({
    kind: "role",
    id: role.id,
    name: role.name,
    color: hues.get(role.id) ?? null,
    summary: tieredRoleAbilities(role, inputs.roles, inputs.isHidden),
    held: held.has(role.id),
    disabledReason: roleReason(role, inputs, standing),
  });

  const sections: AssignmentSection[] = [];
  // Picking a base role takes the member's other one away, which the API
  // rank-checks too. Once a peer (#5843) or a member above (#5903) is
  // reachable, their base role can sit at or above the viewer's own rank, so
  // the row says so rather than the member.
  const baseRoles = baseRolesInOrder(inputs.roles);
  const swapReason = (role: TieredRole): string | null =>
    !held.has(role.id) &&
    baseRoles.some(
      (other) =>
        other.id !== role.id &&
        held.has(other.id) &&
        !assignsRole(inputs.reach, other, inputs.tiers, standing),
    )
      ? ASSIGN_CAPTIONS.takesAwayAbove
      : null;
  const baseRows = baseRoles
    .filter((role) => matches(role.name))
    .map((role) => {
      const row = roleRow(role);
      return {
        ...row,
        disabledReason: row.disabledReason ?? swapReason(role),
        exclusive: true,
      };
    });
  if (baseRows.length > 0) {
    sections.push({ key: "base", title: BASE_ROLE_HEADING, rows: baseRows });
  }
  const tierIds = new Set(inputs.tiers.map((tier) => tier.id));
  for (const tier of [...inputs.tiers].sort(
    (a, b) => a.position - b.position,
  )) {
    const rows = assignable
      .filter((role) => role.tier_id === tier.id)
      .sort(byOrder)
      .map(roleRow);
    if (rows.length > 0)
      sections.push({ key: tier.id, title: tier.name, rows });
  }
  const outside = assignable
    .filter((role) => role.tier_id === null || !tierIds.has(role.tier_id))
    .sort(byOrder)
    .map(roleRow);
  if (outside.length > 0) {
    sections.push({
      key: "outside",
      title: inputs.outsideTitle ?? "Other roles",
      rows: outside,
    });
  }

  return sections;
}

/** The heading of the base role section, the same on both apps. */
export const BASE_ROLE_HEADING = "Base role";

/** What a member with no base role shows where it would be. */
export const NO_BASE_ROLE_LABEL = "No base role";

/** The chapter's base roles in their one order: New Member, Actives, Alumni. */
export function baseRolesInOrder<R extends { system_key?: string | null }>(
  roles: readonly R[],
): R[] {
  const order = (role: R) =>
    (BASE_ROLE_SYSTEM_KEYS as readonly unknown[]).indexOf(role.system_key);
  return roles.filter(isBaseRole).sort((a, b) => order(a) - order(b));
}

/** Shared with the API's join notice: `@repo/validation`. */
export { needsBaseRole };

/**
 * The Members Role filter's pick for members holding none of New Member,
 * Actives and Alumni (#5802), most often those who joined with Everyone
 * alone. Offered on web and the phone, beside "Any role", to whoever can
 * give roles.
 */
export const NO_BASE_ROLE_FILTER = "no-base-role" as const;

/**
 * Whether a member passes the Role filter: any role (`null`), a role they
 * hold, or {@link NO_BASE_ROLE_FILTER} when they hold no base role.
 */
export function matchesRoleFilter(
  roles: readonly { id: string; system_key?: string | null }[],
  heldRoleIds: readonly string[],
  roleFilter: string | null,
): boolean {
  if (roleFilter === null) return true;
  if (roleFilter === NO_BASE_ROLE_FILTER) {
    return needsBaseRole(roles, heldRoleIds);
  }
  return heldRoleIds.includes(roleFilter);
}

/**
 * A chip on the profile: a role the member has, or one of the facts the
 * About row shows (`memberAboutChips`).
 */
export type AssignmentChip = {
  kind: "role" | "about";
  id: string;
  name: string;
  color: string | null;
  /**
   * Whether the viewer can take it away from the chip itself: a role they
   * may give. An About chip never can; it changes with the member's details.
   */
  removable: boolean;
};

/**
 * The member's About row, under Roles on both apps' profile (Shawn,
 * 2026-11-30, #6290): their pledge class, class year (with its standing,
 * "Sophomores · Class of 2029") and major, read from their own details.
 * These were the automatic groups' chips until Groups went; they show the
 * same facts, apart from roles, under a name that isn't "Groups". A fact the
 * member doesn't have is left out, so a member with none shows no row.
 */
export function memberAboutChips(
  details: {
    pledgeClassName: string | null;
    graduationYear: number | null;
    major: string | null;
  },
  now: Date = new Date(),
): AssignmentChip[] {
  const chips: AssignmentChip[] = [];
  const about = (id: string, name: string) =>
    chips.push({ kind: "about", id, name, color: null, removable: false });
  const pledgeClass = details.pledgeClassName?.trim();
  if (pledgeClass) about("pledge-class", pledgeClass);
  if (details.graduationYear != null) {
    about("class-year", classYearLabel(details.graduationYear, now));
  }
  const major = details.major?.replace(/\s+/g, " ").trim();
  if (major) about("major", major);
  return chips;
}

/**
 * The member's roles as chips, highest-ranked first, by the same rank every
 * other surface uses (`compareRolesByRank`, `spec/behavior/rbac.md` § Rank),
 * the Everyone role left out.
 */
export function memberRoleChips(inputs: {
  roles: readonly TieredRole[];
  tiers: readonly TierRow[];
  heldRoleIds: readonly string[];
  reach: Reach;
  canManageRoles: boolean;
  /** The member's `users.id`, so the rank rules can place them. */
  userId?: string;
}): AssignmentChip[] {
  const positions = tierPositionsOf(inputs.tiers);
  const held = new Set(inputs.heldRoleIds);
  const standing = standingOf(inputs);
  const hues = tieredRoleHues(inputs.roles, inputs.tiers);
  return inputs.roles
    .filter((role) => held.has(role.id) && !isEveryoneRole(role))
    .sort((a, b) => compareRolesByRank(a, b, positions))
    .map((role) => ({
      kind: "role",
      id: role.id,
      name: role.name,
      color: hues.get(role.id) ?? null,
      removable:
        inputs.canManageRoles &&
        inputs.reach.known &&
        !isWildcardRole(role) &&
        assignsRole(inputs.reach, role, inputs.tiers, standing),
    }));
}

/**
 * How many chips a profile's Roles or About row shows before it folds the
 * rest behind "+N more" (Shawn, 2026-11-20, #5783: a member holding a
 * position, a floor, a tree and majors had a wall of chips). Discord's
 * profile lists every role; this keeps the top three, in rank order, and
 * opens the rest in place.
 */
export const CHIP_PREVIEW_COUNT = 3;

export type ChipCut<T> = {
  /** The chips to draw now. */
  shown: T[];
  /** How many the row folds away, 0 when it shows them all. */
  hidden: number;
  /**
   * The toggle after the chips: "+N more" while folded, "Show less" once
   * opened, or `null` when the row is short enough to need neither.
   */
  toggle: { label: string; expands: boolean } | null;
};

/**
 * The cut one Roles or About row makes, the same on web and phone. Chips
 * arrive in their order (`memberRoleChips` ranks them), so the first three
 * are the member's highest. A row that would fold away only one chip shows
 * it instead: "+1 more" takes about the room of the chip it hides.
 *
 * `preview` is how many it keeps when folded: a profile whose title already
 * stands as its own chip before the row keeps one fewer, so the head still
 * shows three (#3726 follow-up).
 */
export function cutChips<T>(
  chips: readonly T[],
  expanded: boolean,
  preview: number = CHIP_PREVIEW_COUNT,
): ChipCut<T> {
  if (chips.length <= preview + 1) {
    return { shown: [...chips], hidden: 0, toggle: null };
  }
  if (expanded) {
    return {
      shown: [...chips],
      hidden: 0,
      toggle: { label: "Show less", expands: false },
    };
  }
  const hidden = chips.length - preview;
  return {
    shown: chips.slice(0, preview),
    hidden,
    toggle: { label: `+${hidden} more`, expands: true },
  };
}

/**
 * The toggle's accessible name on both apps: its visible words first, so a
 * voice-control "Tap Show less" still finds it, then which row it opens
 * ("+5 more roles").
 */
export function chipToggleName(
  toggle: { label: string },
  noun: "roles",
): string {
  return `${toggle.label} ${noun}`;
}
