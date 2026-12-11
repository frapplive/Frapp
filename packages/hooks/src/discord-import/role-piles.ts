import type { MatchKind, RoleChoice, RoleIssue } from "./role-matching";
import type { StagedRole } from "./staged";

/**
 * The Discord import's role step (#2818), as plain logic both the legacy
 * wizard and the new Settings page read.
 */

/**
 * Why every role is held on Skip: the viewer cannot manage roles, or the
 * roles (or the viewer's permissions) could not be loaded, which a retry may
 * fix. An all-Skip mapping is always accepted, so either way the import can
 * go on, with each private channel's readers chosen by hand.
 */
export type RoleStepLock =
  { reason: "permission" } | { reason: "unavailable"; retry: () => void };

/** Rows an open pile shows before "Show N more". */
export const PILE_LIMIT = 15;

export type PileKey = "access" | "matched" | "none";

export interface RolePiles {
  /** No match, and it could read a private channel: most channels first. */
  access: StagedRole[];
  /** A same-name or close match. */
  matched: StagedRole[];
  /** No match and nothing gated. */
  none: StagedRole[];
}

/**
 * Sorts the roles into three piles by what they do, fixed by each role's
 * starting match so a row never jumps pile while it is being changed.
 */
export function rolePiles(
  roles: readonly StagedRole[],
  privateReads: ReadonlyMap<string, number>,
  startingMatches: Record<string, MatchKind>,
): RolePiles {
  const reads = (role: StagedRole) => privateReads.get(role.roleId) ?? 0;
  const sorted = [...roles].sort((a, b) => reads(b) - reads(a));
  const piles: RolePiles = { access: [], matched: [], none: [] };
  for (const role of sorted) {
    if (startingMatches[role.roleId]) piles.matched.push(role);
    else if (reads(role) > 0) piles.access.push(role);
    else piles.none.push(role);
  }
  return piles;
}

/** How many roles are matched, made new, and skipped. */
export function roleCounts(
  roles: readonly StagedRole[],
  choices: Record<string, RoleChoice>,
): Record<RoleChoice["action"], number> {
  const counts = { existing: 0, new: 0, ignore: 0 };
  for (const role of roles) {
    counts[choices[role.roleId]?.action ?? "ignore"] += 1;
  }
  return counts;
}

/** Each role's problems, by role id. */
export function problemsByRole(
  issues: readonly RoleIssue[],
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const issue of issues) {
    map.set(issue.roleId, [...(map.get(issue.roleId) ?? []), issue.message]);
  }
  return map;
}

/**
 * The rows an open pile shows: the first `PILE_LIMIT`, and any past it with
 * a problem, since Continue waits on it and a hidden reason is no reason.
 */
export function pileRowsShown(
  roles: readonly StagedRole[],
  problems: ReadonlyMap<string, readonly string[]>,
  all: boolean,
): StagedRole[] {
  if (all) return [...roles];
  return roles.filter(
    (role, index) =>
      index < PILE_LIMIT || (problems.get(role.roleId)?.length ?? 0) > 0,
  );
}

/** A role made a new role keeps the name it was given, else its own. */
export function asNewRole(
  role: StagedRole,
  current: RoleChoice | undefined,
): RoleChoice {
  return current?.action === "new"
    ? current
    : { action: "new", name: role.roleName.trim() };
}

/** "Could read 3 private channels". */
export function readsLabel(reads: number): string {
  return reads > 0
    ? `Could read ${reads} private channel${reads === 1 ? "" : "s"}`
    : "Could read no private channel";
}

export const ROLE_STEP_WORDS = {
  intro:
    "Pick what each Discord role becomes. Private channels are readable by the Frapp roles theirs map to. Nobody is added to a role.",
  lockPermission:
    "Mapping a role creates roles and gives them access, which needs permission to manage roles. Every role stays on Skip, so you choose who can read each private channel yourself.",
  lockUnavailable:
    "Frapp could not load your chapter's roles, so every role stays on Skip and you choose who can read each private channel yourself.",
  retry: "Try again",
  noRoles:
    "Frapp found no roles to map in this server. Choose who can read each private channel on the next step.",
  pileAccess: "Open private channels",
  pileMatched: "Match your roles",
  pileNone: "Open no private channel",
  createAll: "Create all",
  skipAll: "Skip all",
  newRole: "New role",
  skip: "Skip",
  closeMatch: "Close match",
  createSelected: "Create as new roles",
  mapTo: "Map to…",
  mapSelected: "Map the selected roles to",
  clear: "Clear",
  selectedRegion: "Selected roles",
  showFewer: "Show fewer",
  showMore: (count: number) => `Show ${count} more`,
  selected: (count: number) => `${count} selected`,
  becomes: (name: string) => `${name} becomes`,
  select: (name: string) => `Select ${name}`,
  rename: (name: string) => `Rename the new role for ${name}`,
  newName: (name: string) => `New role name for ${name}`,
  renamedAs: (name: string) => `as ${name}`,
  createPile: (title: string) => `Create every role in ${title} as a new role`,
  skipPile: (title: string) => `Skip every role in ${title}`,
  accessMeta: (count: number) => `${count} · most channels first`,
  matchedMeta: (count: number, close: number) =>
    close > 0
      ? `${count} · ${close} close match${close === 1 ? "" : "es"} to check`
      : `${count}`,
} as const;
