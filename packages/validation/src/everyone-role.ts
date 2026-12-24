import { chapterGroupKindLabel } from "./chapter-groups";
import {
  ASK_MENTION_NAME,
  foldMentionName,
  opensOnAskHandle,
} from "./mentions";

/**
 * The chapter's Everyone role, the floor every member stands on (Paul,
 * 2026-11-21: "Everyone comes in as nothing and gets no access to any private
 * channels by default. Then we give them a role and all 3 of the base roles
 * provide access based on how the chapter set it up").
 *
 * Like Discord's `@everyone`, every member of the chapter holds it, always,
 * whatever else they hold. It sits outside the tiers, so it ranks below all
 * of them, and it gives only what anyone in the chapter may do: the directory
 * and the channels open to the whole chapter. No list, chip, filter or picker
 * offers it, nobody assigns or removes it, and pinging it means `@everyone`
 * (`spec/behavior/rbac.md` § The Everyone role).
 *
 * Until 2026-11-21 (#4191) "Everyone" was the old Member role renamed and
 * hidden, keyed `MEMBER` and sitting in the members' tier, so everyone who
 * joined landed as a full member. That row is now the Actives base role
 * ({@link ACTIVE_ROLE_SYSTEM_KEY}) and this one is new.
 */
export const EVERYONE_ROLE_SYSTEM_KEY = "EVERYONE";

/**
 * The Actives base role: the chapter's full members, brothers or sisters
 * (Paul, 2026-11-21, named "Actives" for new chapters; a chapter renames it).
 * The row that was the seeded Member role, and from #4191 to 2026-11-21 the
 * hidden Everyone role, keeps its `MEMBER` key, id, tier, permissions and
 * holders, so every stored reference to it (channel lists, events, invites)
 * now means the actives.
 */
export const ACTIVE_ROLE_SYSTEM_KEY = "MEMBER";

/**
 * Whether a role row is the Actives base role. It can't leave its tier
 * (the API answers `role.everyone_fixed`), so the role pages lock its tier.
 */
export function isActiveRole(role: unknown): boolean {
  if (!role || typeof role !== "object") return false;
  return (
    (role as Record<string, unknown>).system_key === ACTIVE_ROLE_SYSTEM_KEY
  );
}

/** The Actives role's seeded name in a new chapter. */
export const ACTIVE_ROLE_NAME = "Actives";

/** The New Member base role's key: a pledge, until they're initiated. */
export const NEW_MEMBER_ROLE_SYSTEM_KEY = "NEW_MEMBER";

/**
 * The three base roles, one of which an officer gives each member: New
 * Member, Actives and Alumni (shown to Paul as new members, brothers and
 * grads). A member holds at most one; giving one takes the others away.
 */
export const BASE_ROLE_SYSTEM_KEYS = [
  NEW_MEMBER_ROLE_SYSTEM_KEY,
  ACTIVE_ROLE_SYSTEM_KEY,
  "ALUMNI",
] as const;

/** Whether a role row is one of the three base roles. */
export function isBaseRole(role: unknown): boolean {
  if (!role || typeof role !== "object") return false;
  const key = (role as Record<string, unknown>).system_key;
  return (BASE_ROLE_SYSTEM_KEYS as readonly unknown[]).includes(key);
}

/**
 * Whether a member holds none of the chapter's base roles (#5802), so an
 * officer still has to give them New Member, Actives or Alumni. The one rule
 * the profile's "No base role" chip, the Members Role filter and the
 * officers' join notice all read. Ids are compared lower-cased, as the guard
 * compares them. A chapter with no base roles never asks for one.
 */
export function needsBaseRole(
  roles: readonly { id: string; system_key?: string | null }[],
  heldRoleIds: readonly string[],
): boolean {
  const base = roles.filter(isBaseRole);
  if (base.length === 0) return false;
  const held = new Set(heldRoleIds.map((id) => id.toLowerCase()));
  return !base.some((role) => held.has(role.id.toLowerCase()));
}

/** What a member with none of the base roles is called, wherever roles are listed. */
export const NO_BASE_ROLE_LABEL = "No base role";

/** The Everyone role's name. Fixed: the API refuses to rename it. */
export const EVERYONE_ROLE_NAME = "Everyone";

/**
 * The heading chat's member list files a reader under when Everyone is the
 * highest role they hold: the rest of the chapter, as Discord's member list
 * puts everyone without a role shown apart under one plain group. "Everyone"
 * there would read as a role, and no list offers that role.
 */
export const EVERYONE_MEMBER_LIST_HEADING = "Members";

/** How the mention picker writes it: `@everyone`, as Discord does. */
export const EVERYONE_MENTION_NAME = "everyone";

/**
 * `@here`: the members of the channel who are online right now, as Slack and
 * Discord have it (2026-11-12). Not a role: the API reads who is online off
 * the chapter's presence when the message lands, and the Everyone role's
 * switch says who may use it, as one Discord permission covers both
 * (`spec/behavior/chat/README.md` § Role mentions).
 */
export const HERE_MENTION_NAME = "here";

/**
 * Whether a role row is the chapter's Everyone role. Read defensively, since
 * `GET /v1/roles` declares no response schema.
 */
export function isEveryoneRole(role: unknown): boolean {
  return (
    !!role &&
    typeof role === "object" &&
    (role as Record<string, unknown>).system_key === EVERYONE_ROLE_SYSTEM_KEY
  );
}

/**
 * What the Everyone role always keeps (#5820). Every member holds Everyone,
 * so taking `members:view` off it would lock a member with no base role out
 * of chat, the roster and events, with nothing to warn whoever later takes
 * that member's base role away (Paul's pick on #5802: "a member with no base
 * role reads and posts in the channels open to the whole chapter"). The API
 * refuses a save that takes it away (`400`, `role.everyone_fixed`); the role
 * pages and a module's Who can draw it locked. Everyone's other permissions
 * stay editable.
 */
export const EVERYONE_KEPT_PERMISSIONS: readonly string[] = ["members:view"];

/** The caption on a permission the Everyone role keeps. */
export const EVERYONE_KEEPS_PERMISSION =
  "Every member keeps this, so nobody without a base role is locked out.";

/**
 * Whether `permission` is one the Everyone role keeps, on that role: the
 * role pages and Who can lists lock it on, and the API refuses its removal.
 */
export function everyoneKeepsPermission(
  role: unknown,
  permission: string,
): boolean {
  return isEveryoneRole(role) && EVERYONE_KEPT_PERMISSIONS.includes(permission);
}

/**
 * The chapter-wide mention a role name would read as, `everyone` or `here`,
 * or `null` when it reads as neither. The API refuses either name for a new
 * or renamed role (the Everyone role keeps its own), since the token would
 * stop reaching what it says.
 */
export function reservedMentionName(
  name: string,
): typeof EVERYONE_MENTION_NAME | typeof HERE_MENTION_NAME | null {
  const folded = foldMentionName(name);
  if (folded === EVERYONE_MENTION_NAME) return EVERYONE_MENTION_NAME;
  if (folded === HERE_MENTION_NAME) return HERE_MENTION_NAME;
  return null;
}

/**
 * The reserved mention a new or renamed role or tier name would collide with:
 * `everyone` or `here` as {@link reservedMentionName} reads them, or `Frapp`
 * when the name is the assistant's handle or opens on it ("Frapp",
 * "Frapp Team"), since `@Frapp` followed by anything is always the
 * assistant's (#4713) and such a role could never be pinged (#4858).
 * `null` when the name is free.
 */
export function reservedRoleName(
  name: string,
):
  | typeof EVERYONE_MENTION_NAME
  | typeof HERE_MENTION_NAME
  | typeof ASK_MENTION_NAME
  | null {
  const reserved = reservedMentionName(name);
  if (reserved !== null) return reserved;
  return opensOnAskHandle(name) ? ASK_MENTION_NAME : null;
}

/**
 * Why a role or tier can't take `name`, as one sentence the API answers
 * before asking for another name, or `null` when the
 * name is free ({@link reservedRoleName}).
 */
export function reservedRoleNameReason(name: string): string | null {
  const reserved = reservedRoleName(name);
  if (reserved === null) return null;
  const shown = name.trim();
  if (reserved === ASK_MENTION_NAME) {
    return `"${shown}" starts with @Frapp, which is kept for asking Frapp, so nobody could mention it.`;
  }
  return `"${shown}" is what @${reserved} reads as.`;
}

/** A row of `GET /v1/channels/mention-roles`, as far as {@link withHereMention} reads it. */
export interface HereMentionSource {
  role_id: string;
  name: string;
  mentionable: boolean;
}

/**
 * The mention roles with `@here` added right after `@everyone`, for both
 * pickers and the chip test. It follows `@everyone`'s `mentionable`, which is
 * the Everyone role's switch, the rule the API applies when the message lands
 * (`ChatMentionService`). The API's list leaves it out because `role_id` is a
 * role's uuid and `@here` is not a role; its row here takes a client-only id.
 * No `@everyone` row (the legacy gap with no Everyone role) adds none.
 */
export function withHereMention<R extends HereMentionSource>(
  roles: readonly R[],
): R[] {
  const at = roles.findIndex((role) => role.name === EVERYONE_MENTION_NAME);
  if (at === -1) return [...roles];
  const everyone = roles[at]!;
  const here: R = {
    ...everyone,
    role_id: `${everyone.role_id}:${HERE_MENTION_NAME}`,
    name: HERE_MENTION_NAME,
  };
  return [...roles.slice(0, at + 1), here, ...roles.slice(at + 1)];
}

/**
 * What a mention picker's role row says at its end: `@everyone` and `@here`
 * say who they reach, as Slack's and Discord's pickers do, and anything else
 * says what it is: "Role", "Tier", or for a group what kind it is, "Pledge
 * class", "Class year" or "Major" (#4076, #6317), so a tier and a role that
 * share a name read apart. `kind` is the row's `kind` from
 * `GET /v1/channels/mention-roles` and `groupKind` its `group_kind`; an API
 * from before tiers and groups were pingable sends no kind, and every row it
 * sends is a role.
 */
export function mentionRoleHint(
  name: string,
  kind?: string | null,
  groupKind?: string | null,
): string {
  const reserved = reservedMentionName(name);
  if (reserved === EVERYONE_MENTION_NAME) return "Notifies the whole channel";
  if (reserved === HERE_MENTION_NAME) return "Notifies who's online";
  if (kind === "tier") return "Tier";
  if (kind === "group") return chapterGroupKindLabel(groupKind);
  return "Role";
}

/** A role row as {@link rolesAfterSave} reads it. */
export interface EveryoneSaveRole {
  id: string;
  system_key?: string | null;
  permissions?: readonly string[] | null;
}

/**
 * The role ids a member ends up with when a save asks for `requested`.
 *
 * - **Everyone is always held.** Nobody ticks or unticks it (no client offers
 *   it), so whatever the save sent, it comes back on the list, last.
 * - **One base role at most.** New Member, Actives and Alumni are one choice:
 *   a save that adds one takes away the others the member held, so making a
 *   pledge an active, or an active a grad, is one tap, as unticking Member and
 *   ticking Alumni used to be two. A save that sends several without adding
 *   any keeps them as sent, and the API refuses it (`role.base_conflict`).
 * - Nothing else is given or taken: a member with no base role keeps only
 *   Everyone, and an officer's roles stack on top of their base role.
 *
 * The API applies this to every `PATCH /v1/members/:id/roles`; web's member
 * sheet and mobile's roles sheet apply it before saving, so the list they
 * show is the list that lands.
 */
export function rolesAfterSave(
  requested: readonly string[],
  held: readonly string[],
  roles: readonly EveryoneSaveRole[],
): string[] {
  const everyone = roles.find(isEveryoneRole);
  const byId = new Map(roles.map((role) => [role.id, role]));
  const isBase = (id: string) => isBaseRole(byId.get(id));
  const others = [...new Set(requested.filter((id) => id !== everyone?.id))];
  const added = others.filter((id) => isBase(id) && !held.includes(id));
  const keep = added.length > 0 ? added[added.length - 1] : null;
  const settled = keep
    ? others.filter((id) => !isBase(id) || id === keep)
    : others;
  return everyone ? [...settled, everyone.id] : settled;
}

/** The base roles a role list holds, in list order. */
export function baseRoleIds(
  roleIds: readonly string[],
  roles: readonly EveryoneSaveRole[],
): string[] {
  const byId = new Map(roles.map((role) => [role.id, role]));
  return roleIds.filter((id) => isBaseRole(byId.get(id)));
}
