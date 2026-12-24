/**
 * Self-assignable roles (#4958): roles members join and leave themselves, as
 * Discord's onboarding questions and reaction-role bots (Carl-bot) hand out
 * interest roles. Officers holding `roles:manage` choose which.
 *
 * Nobody may pick their way into power, so a role is pickable only while it
 * is safe (`spec/behavior/rbac.md` § Self-assignable roles):
 *
 * - **no system key**: never President, Everyone, New Member or Alumni;
 * - **outside the tiers**: a role there ranks below every tier, so it is never
 *   above Everyone and never a presidency claim-walk candidate, and no tier
 *   edit or reorder hands it a permission or lifts it;
 * - **no permission beyond seeing its channels**: none at all, or only
 *   `channels:read:<slug>` keys (what the Discord import gave its roles). What
 *   it opens is the channels whose who-can-see and who-can-post lists name it;
 * - **included in everything**: none of its Included in switches is off
 *   (`role-inclusion.ts`), so nobody picks their way out of a required event,
 *   a task or a study hours goal (#8816).
 *
 * The database holds a second copy (`role_self_assignable_safe`, migration
 * `20261114171856`, and `roles_self_assignable_included`, `20261224011507`),
 * whose constraints refuse any write that leaves a marked role unsafe. This copy is what the API answers 400 with and what clients
 * explain a disabled switch by. Each copy is tested on its own against the
 * same cases and nothing compares them, so change both together.
 */

import { ROLE_AREAS, roleIncludes, type RoleInclusion } from "./role-inclusion";

/** The one permission prefix a self-assignable role may carry. */
const SELF_ASSIGNABLE_PERMISSION_PREFIX = "channels:read:";

/** A keyed role (President, Everyone, New Member, Alumni): 400. */
export const SELF_ASSIGNABLE_KEYED_CODE = "role.self_assignable_keyed";
/** A role in a tier: 400. */
export const SELF_ASSIGNABLE_TIERED_CODE = "role.self_assignable_tiered";
/** A role holding a permission beyond `channels:read:<slug>`: 400. */
export const SELF_ASSIGNABLE_PERMISSIONS_CODE =
  "role.self_assignable_permissions";
/** A role that leaves its holders out of something: 400. */
export const SELF_ASSIGNABLE_LEAVES_OUT_CODE =
  "role.self_assignable_leaves_out";
/** Joining or leaving a role that isn't marked, or isn't safe: 403. */
export const NOT_SELF_ASSIGNABLE_CODE = "role.not_self_assignable";

/** Why a role can't be made self-assignable, as the API's error code says. */
export type SelfAssignableRefusal =
  | typeof SELF_ASSIGNABLE_KEYED_CODE
  | typeof SELF_ASSIGNABLE_TIERED_CODE
  | typeof SELF_ASSIGNABLE_PERMISSIONS_CODE
  | typeof SELF_ASSIGNABLE_LEAVES_OUT_CODE;

/** The fields of a role the rule reads; `GET /v1/roles` rows carry them. */
export interface SelfAssignableRoleFields extends RoleInclusion {
  system_key?: string | null;
  tier_id?: string | null;
  permissions?: readonly string[] | null;
}

/** Whether `permission` is one a self-assignable role may carry. */
function isSelfAssignablePermission(permission: string): boolean {
  return (
    permission.startsWith(SELF_ASSIGNABLE_PERMISSION_PREFIX) &&
    permission.length > SELF_ASSIGNABLE_PERMISSION_PREFIX.length
  );
}

/**
 * The first rule a role breaks, or `null` when it may be self-assignable.
 * Checked in this order, so a keyed role in a tier reads as keyed.
 */
export function selfAssignableRefusal(
  role: SelfAssignableRoleFields,
): SelfAssignableRefusal | null {
  // `!= null`, as the database's `is null`: an empty string is still a key.
  if (role.system_key != null) return SELF_ASSIGNABLE_KEYED_CODE;
  if (role.tier_id != null) return SELF_ASSIGNABLE_TIERED_CODE;
  if (ROLE_AREAS.some((area) => !roleIncludes(role, area))) {
    return SELF_ASSIGNABLE_LEAVES_OUT_CODE;
  }
  if ((role.permissions ?? []).some((p) => !isSelfAssignablePermission(p))) {
    return SELF_ASSIGNABLE_PERMISSIONS_CODE;
  }
  return null;
}

export const SELF_ASSIGNABLE_REFUSAL_COPY: Record<
  SelfAssignableRefusal,
  string
> = {
  [SELF_ASSIGNABLE_KEYED_CODE]:
    "Built-in roles like President, Everyone, New Member and Alumni are always given by officers.",
  [SELF_ASSIGNABLE_TIERED_CODE]:
    "Roles members pick themselves sit outside the tiers, since a tier carries rank. Move it out, or turn off Non-chapter business.",
  [SELF_ASSIGNABLE_PERMISSIONS_CODE]:
    "Roles members pick themselves can't carry permissions, since anyone can join them. Turn its permissions off, or turn off Non-chapter business.",
  [SELF_ASSIGNABLE_LEAVES_OUT_CODE]: "Only for roles included in everything.",
};

/**
 * What the role page's Non-chapter business switch says under its label, on
 * web and the phone, while the role can be marked. One short line (#6029,
 * settings rows): what it opens and what turning it off keeps are the
 * behaviour spec's, not the switch's.
 */
export const SELF_ASSIGNABLE_SWITCH_DESCRIPTION =
  "Members add and remove this role themselves, like an intramurals team.";

/**
 * The footnote under the Roles overview's Non-chapter business group, on web
 * and the phone (#6029: one muted line under a group).
 */
export const SELF_ASSIGNABLE_SECTION_CAPTION =
  "Members add and remove these themselves, like intramurals or a study group.";

/**
 * The section's Add role (#5736), on web and the phone: it creates a role
 * already outside the tiers, holding nothing, and marked for members to pick
 * (`POST /v1/roles` with `self_assignable: true`), then opens its page.
 */
export const NEW_PICKABLE_ROLE_COPY = {
  add: "Add role",
  title: "New Non-chapter business role",
  placeholder: "Intramural soccer",
  hint: "Members can join it as soon as it's added. To open a channel to it, edit the channel and add this role to who can see it.",
  failed: "Couldn't add the role",
  failedBody: "Check the name isn't already used, then try again.",
} as const;

/**
 * A role picker in chat (`kind: "role_picker"`, #4958): a card an officer
 * posts listing some of these roles, with a Join or Leave button beside each,
 * as Discord's reaction-role bots and Slack's interactive messages do. The
 * limits below are the API's (`role-picker-card-rules.ts`) and the forms'.
 */
export const ROLE_PICKER_TITLE_MAX_LENGTH = 100;
/** The most roles one picker lists. */
export const ROLE_PICKER_ROLES_MAX = 25;
/** The title a picker gets when its officer leaves the field empty. */
export const ROLE_PICKER_DEFAULT_TITLE = "Pick your roles";
