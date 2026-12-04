import { joinNamesCapped } from "./ai-copy";
import { mentionRoleHint, reservedMentionName } from "./everyone-role";
import {
  PERMISSION_MODULES,
  permissionDefinition,
  RETIRED_PERMISSIONS,
  type PermissionModuleKey,
} from "./permission-registry";
import { WILDCARD_PERMISSION } from "./permissions";

/**
 * One muted line under a role's name saying what it can do (#6744, Winston
 * 2026-12-03: "different ability with different roles makes it tough to see
 * and differentiate them quickly"), as Slack's and Linear's role pickers
 * put a description under each role. Shared by both apps' Roles lists and
 * role pickers so they say the same; `spec/behavior/rbac.md` § Role Lifecycle
 * owns the wording.
 */

/** A role's line when it can do everything (the President). */
export const ROLE_ABILITIES_ALL = "Can do everything";
/** A role's line when it adds nothing to what every member can do. */
export const ROLE_ABILITIES_NONE = "No extra permissions";

/** How many areas a line names before it folds the rest into "and N more". */
export const ROLE_ABILITIES_SHOWN = 3;

/**
 * What an area is called inside a sentence ("manages members, events and
 * tasks"): its catalog label in lower case, except Chapter, which on its own
 * would read as managing the chapter itself.
 */
function areaWord(entry: (typeof PERMISSION_MODULES)[number]): string {
  return entry.key === "chapter"
    ? "chapter settings"
    : entry.label.toLowerCase();
}

/**
 * Seeing is not managing: a permission whose action is a read ("view",
 * "view_all", council's "recruitment_view" and "pnm_group_view", "read_notes")
 * makes a role "see" an area rather than "manage" it.
 */
function isReadOnly(permission: string): boolean {
  const action = permission.split(":")[1] ?? "";
  return /(^|_)view($|_)/.test(action) || action === "read_notes";
}

/**
 * What a role can do beyond what every member can, in one short sentence:
 * "Manages members, events and tasks", "Sees members and points", "Can do
 * everything" or "No extra permissions".
 *
 * `permissions` are the role's effective ones (its tier's with its overrides
 * applied, as the API serves them) and `everyone` the Everyone role's, which
 * every member holds. Areas are named in `PERMISSION_MODULES` order, which
 * runs from the chapter's running (settings, members, chat) to its
 * programmes, and at most {@link ROLE_ABILITIES_SHOWN} of them. Frapp
 * Intelligence's switches, retired permissions and strings the registry
 * doesn't know name no area. `hidden` leaves out what a chapter can't see
 * (`useIsPermissionHidden`), as the role pages do.
 */
export function roleAbilitiesLine(
  permissions: readonly string[],
  everyone: readonly string[] = [],
  hidden: (permission: string) => boolean = () => false,
): string {
  if (permissions.includes(WILDCARD_PERMISSION)) return ROLE_ABILITIES_ALL;
  const baseline = new Set(everyone);
  const manages = new Set<PermissionModuleKey>();
  const sees = new Set<PermissionModuleKey>();
  for (const permission of permissions) {
    if (baseline.has(permission) || RETIRED_PERMISSIONS.has(permission)) {
      continue;
    }
    if (permission.startsWith("ai:") || hidden(permission)) continue;
    const definition = permissionDefinition(permission);
    if (!definition) continue;
    (isReadOnly(permission) ? sees : manages).add(definition.module);
  }
  const inOrder = (set: ReadonlySet<PermissionModuleKey>) =>
    joinNamesCapped(
      PERMISSION_MODULES.filter((entry) => set.has(entry.key)).map(areaWord),
      ROLE_ABILITIES_SHOWN,
    );
  if (manages.size > 0) return `Manages ${inOrder(manages)}`;
  if (sees.size > 0) return `Sees ${inOrder(sees)}`;
  return ROLE_ABILITIES_NONE;
}

/** "1 person", "4 people", "No one". */
export function peopleCountLabel(count: number): string {
  if (count <= 0) return "No one";
  return count === 1 ? "1 person" : `${count} people`;
}

/** A mention row's role, tier or group as {@link mentionRoleLine} reads it. */
export interface MentionRoleLineSource {
  name: string;
  /** `role`, `tier` or `group`; none from an older API, a role. */
  kind?: string | null;
  group_kind?: string | null;
  /** The role's tier's name; none for a tier, a group or a role outside. */
  tier?: string | null;
  /** How many members the mention reaches; none from an older API. */
  member_count?: number | null;
}

/**
 * The muted line under a role row's name in the `@` picker (#6744): what it
 * is, then how many people the mention notifies, "Officers · 4 people",
 * since in a mention picker who gets pinged matters more than what the role
 * may do. A role names its tier ("Role" outside the tiers), a tier "Tier",
 * a group its kind ("Pledge class"). `@everyone` and `@here` keep saying who
 * they reach (`mentionRoleHint`), and an API from before the count reads as
 * the kind alone.
 */
export function mentionRoleLine(role: MentionRoleLineSource): string {
  const hint = mentionRoleHint(role.name, role.kind, role.group_kind);
  if (reservedMentionName(role.name) !== null) return hint;
  const what =
    (role.kind ?? "role") === "role" && role.tier?.trim()
      ? role.tier.trim()
      : hint;
  if (typeof role.member_count !== "number") return what;
  return `${what} · ${peopleCountLabel(role.member_count)}`;
}
