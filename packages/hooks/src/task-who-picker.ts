/**
 * Who a task can be given to, for every picker that asks (`useTaskWho`,
 * `task-who-finder.ts`) and every line that says it (`spec/behavior/
 * tasks.md` § The Who picker).
 *
 * The chapter reads as a tree: everyone in it at the top, then its roles
 * (under their tiers, in the chapter's order, then roles outside every tier)
 * and its groups, down to the people in each.
 *
 * Every member is listed. Whom "everyone" means is the roles' Tasks switches'
 * to say (`@repo/validation`'s `role-inclusion`, #8816), the rule
 * `TaskAudienceReader` holds in the API: the chapter leaves out whoever holds
 * a role with Tasks off or no base role, a class and a tier leave out the
 * first of those, and a role or a person picked is reached whatever the
 * switches say.
 *
 * Pure, with no React and no request: `useWhoDirectory` reads the chapter and
 * hands the rows to {@link buildWhoDirectory}. A pick is a `TaskWho`
 * (`@repo/validation`), which also turns it into the create
 * (`taskWhoRequest`). Every word for one comes from `TASK_AUDIENCE_COPY`.
 */

import { memberLabel } from "./display-names";
import {
  byDisplayOrder,
  normalizeTieredRoles,
  normalizeTiers,
  type TieredRole,
} from "./role-tiers";
import {
  NO_BASE_ROLE_ENTRY,
  NO_BASE_ROLE_LABEL,
  TASK_AUDIENCE_COPY,
  isEveryoneRole,
  leftOutEntries,
  leftOutOf,
  parseTaskFollower,
  roleColorOrNull,
  taskWhoAdded,
  type LeftOutReason,
  type TaskWho,
  type TaskWhoTarget,
} from "@repo/validation";

/** One member a task can be given to. */
interface WhoPerson {
  userId: string;
  /** Their name, or the shared fallback ("Member 2f4a1c") when they set none. */
  name: string;
  /** Whether they set a name: an unnamed viewer still reads "You". */
  named: boolean;
  avatarUrl: string | null;
  isViewer: boolean;
}

/**
 * A role, chapter group or tier (#5473), with the members a task for it
 * reaches now: everyone holding a role, and those in a group or holding a
 * role in a tier, less whoever holds a role with Tasks off.
 */
export interface WhoSet {
  kind: "role" | "group" | "tier";
  id: string;
  name: string;
  /** Whom it reaches, in {@link WhoDirectory.people}'s order. */
  memberIds: string[];
  /** A role's own colour, contrast-checked (`roleColorOrNull`); none for a tier or group. */
  color?: string | null;
}

/**
 * Some of those a task for everyone leaves out, as the forms list and add
 * them (#8816): a role whose Tasks switch is off, or members with no base
 * role.
 */
export interface WhoLeftOut {
  /** The role's id, or `NO_BASE_ROLE_ENTRY`, as `taskWhoChapter` takes it. */
  entry: string;
  name: string;
  color: string | null;
  memberIds: string[];
}

/** A tier heading and its roles, in the chapter's own order. */
interface WhoTier {
  /** `null` for the roles outside every tier, listed after the tiers. */
  id: string | null;
  name: string;
  roles: WhoSet[];
  /**
   * The tier itself as something to pick (#5473): everyone holding a role in
   * it. `null` for the roles outside every tier.
   */
  set: WhoSet | null;
  /**
   * The tier holds the chapter's Everyone role, so it reaches the chapter:
   * the API refuses it as what a task is from (#5473), as it does the role.
   */
  holdsEveryone: boolean;
}

/** The chapter as the picker draws it. */
export interface WhoDirectory {
  /** Every member, the viewer first, then by name. */
  people: WhoPerson[];
  byId: ReadonlyMap<string, WhoPerson>;
  /** Tiers with roles, then the roles in no tier ({@link OTHER_ROLES_HEADING}). */
  tiers: WhoTier[];
  groups: WhoSet[];
  /** Every role, group and tier by id. */
  sets: ReadonlyMap<string, WhoSet>;
  /** Whom a task for everyone reaches, in {@link people}'s order. */
  everyoneIds: string[];
  /**
   * Whether {@link everyoneIds} is that answer. Without the members read or
   * the roles it is every member there is, and no count is said from it.
   */
  everyoneKnown: boolean;
  /** Whom a task for everyone leaves out, less any nobody is in. */
  leftOut: WhoLeftOut[];
  /** Members holding a role with Tasks off, whom a class or tier skips. */
  heldOut: ReadonlySet<string>;
}

/** A member read off `GET /v1/members`, or the roster when that isn't there. */
export interface WhoMemberSource {
  user_id?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  role_ids?: readonly string[] | null;
}

/** A group read off `GET /v1/groups`. */
export interface WhoGroupSource {
  id: string;
  name: string;
  /** A pledge class, class year or major (`ChapterGroupDto.kind`). */
  kind?: string | null;
  member_ids: readonly string[];
}

/** The heading for roles in no tier, after the chapter's own tiers. */
export const OTHER_ROLES_HEADING = "Other roles";
/** The same roles' heading in a chapter with no tiers at all. */
export const ROLES_HEADING = "Roles";
/**
 * The heading over the chapter's pledge classes, class years and majors
 * (Shawn, 2026-11-30, #6317): the lists Frapp keeps from member details,
 * named for what they are now that manual groups are gone (#6290).
 */
export const CLASSES_HEADING = "Classes and majors";
/** The row at the top of the tree. */
export const EVERYONE_IN_CHAPTER = TASK_AUDIENCE_COPY.everyoneIn("the chapter");

/**
 * The directory from the chapter's reads. `members` (`GET /v1/members`) says
 * who holds what; without it the roster stands in for the people
 * (`useWhoDirectory` passes it once the members read has failed), nobody's
 * roles are known, and no role counts anyone. The Everyone role is the
 * chapter row, so it is left out of the roles. A group that reaches nobody is
 * left out (the API's rule; the groups are pledge classes, class years and
 * majors since manual groups went, #6290).
 */
export function buildWhoDirectory(input: {
  members?: readonly WhoMemberSource[] | null;
  roster?: readonly WhoMemberSource[] | null;
  roles?: unknown;
  tiers?: unknown;
  groups?: readonly WhoGroupSource[] | null;
  viewerUserId: string | null | undefined;
}): WhoDirectory {
  const source = input.members ?? input.roster ?? [];
  const seen = new Set<string>();
  const people: WhoPerson[] = [];
  const roleIdsOf = new Map<string, readonly string[]>();
  for (const row of source) {
    const userId = row.user_id ? String(row.user_id) : "";
    if (!userId || seen.has(userId)) continue;
    seen.add(userId);
    const name = memberLabel(row.display_name, userId);
    people.push({
      userId,
      name,
      named:
        typeof row.display_name === "string" && row.display_name.trim() !== "",
      avatarUrl: row.avatar_url ?? null,
      isViewer: userId === input.viewerUserId,
    });
    roleIdsOf.set(userId, row.role_ids ?? []);
  }
  people.sort(
    (a, b) =>
      Number(b.isViewer) - Number(a.isViewer) || a.name.localeCompare(b.name),
  );
  const allIds = people.map((person) => person.userId);
  const sets = new Map<string, WhoSet>();

  const everyRole = normalizeTieredRoles(input.roles).sort(byDisplayOrder);
  const everyoneKnown = !!input.members && Array.isArray(input.roles);
  const reasons = new Map<string, LeftOutReason>();
  if (everyoneKnown) {
    for (const userId of allIds) {
      const reason = leftOutOf(everyRole, "tasks", roleIdsOf.get(userId) ?? []);
      if (reason) reasons.set(userId, reason);
    }
  }
  const everyoneIds = allIds.filter((userId) => !reasons.has(userId));
  const heldOut = new Set(
    allIds.filter((userId) => reasons.get(userId)?.kind === "role"),
  );

  const roles = everyRole.filter((role) => !isEveryoneRole(role));
  const asSet = (role: TieredRole): WhoSet => {
    const set: WhoSet = {
      kind: "role",
      id: role.id,
      name: role.name.trim() || "Unnamed role",
      color: roleColorOrNull(role.color),
      memberIds: allIds.filter((userId) =>
        roleIdsOf.get(userId)?.includes(role.id),
      ),
    };
    sets.set(set.id, set);
    return set;
  };
  const tierRows = normalizeTiers(input.tiers);
  const known = new Set(tierRows.map((tier) => tier.id));
  // A tier reaches everyone holding a role in it, and the whole chapter when
  // it holds the Everyone role, as the API reads it (#5473).
  const tierSet = (id: string, name: string, roleSets: WhoSet[]): WhoSet => {
    const everyone = everyRole.some(
      (role) => role.tier_id === id && isEveryoneRole(role),
    );
    const held = new Set(roleSets.flatMap((role) => role.memberIds));
    const set: WhoSet = {
      kind: "tier",
      id,
      name: name.trim() || "Unnamed tier",
      memberIds: everyone
        ? everyoneIds
        : allIds.filter((userId) => held.has(userId) && !heldOut.has(userId)),
    };
    sets.set(set.id, set);
    return set;
  };
  const tiers: WhoTier[] = tierRows
    .map((tier) => {
      const tierRoles = roles
        .filter((role) => role.tier_id === tier.id)
        .map(asSet);
      return {
        id: tier.id,
        name: tier.name,
        roles: tierRoles,
        set:
          tierRoles.length > 0 ? tierSet(tier.id, tier.name, tierRoles) : null,
        holdsEveryone: everyRole.some(
          (role) => role.tier_id === tier.id && isEveryoneRole(role),
        ),
      };
    })
    .filter((tier) => tier.roles.length > 0);
  const loose = roles.filter(
    (role) => !role.tier_id || !known.has(role.tier_id),
  );
  if (loose.length > 0) {
    tiers.push({
      id: null,
      name: tiers.length > 0 ? OTHER_ROLES_HEADING : ROLES_HEADING,
      roles: loose.map(asSet),
      set: null,
      holdsEveryone: false,
    });
  }

  const leftOut = (everyoneKnown ? leftOutEntries(everyRole, "tasks") : [])
    .map((entry): WhoLeftOut => {
      const role = sets.get(entry);
      return role
        ? {
            entry,
            name: role.name,
            color: role.color ?? null,
            memberIds: role.memberIds,
          }
        : {
            entry,
            name: NO_BASE_ROLE_LABEL,
            color: null,
            memberIds: allIds.filter(
              (userId) => reasons.get(userId)?.kind === "no_base_role",
            ),
          };
    })
    .filter((each) => each.memberIds.length > 0);

  const groups: WhoSet[] = (input.groups ?? []).flatMap((group) => {
    const memberIds = allIds.filter(
      (userId) => group.member_ids.includes(userId) && !heldOut.has(userId),
    );
    if (memberIds.length === 0) {
      return [];
    }
    const set: WhoSet = {
      kind: "group",
      id: group.id,
      name: group.name,
      memberIds,
    };
    sets.set(set.id, set);
    return [set];
  });

  return {
    people,
    byId: new Map(people.map((person) => [person.userId, person])),
    tiers,
    groups,
    sets,
    everyoneIds,
    everyoneKnown,
    leftOut,
    heldOut,
  };
}

/** Every role in the directory, tier by tier. */
export function allRoles(directory: WhoDirectory): WhoSet[] {
  return directory.tiers.flatMap((tier) => tier.roles);
}

/**
 * The members a target reaches, as the picker knows them now: the chapter
 * with whomever it adds of those it leaves out.
 */
function targetMemberIds(
  target: TaskWhoTarget,
  directory: WhoDirectory,
): string[] {
  switch (target.kind) {
    case "chapter": {
      const added = new Set(
        taskWhoAdded(target).flatMap((entry) =>
          entry === NO_BASE_ROLE_ENTRY
            ? (directory.leftOut.find((each) => each.entry === entry)
                ?.memberIds ?? [])
            : (directory.sets.get(entry)?.memberIds ?? []),
        ),
      );
      if (added.size === 0) return directory.everyoneIds;
      for (const userId of directory.everyoneIds) added.add(userId);
      return directory.people
        .map((person) => person.userId)
        .filter((userId) => added.has(userId));
    }
    case "role":
    case "group":
    case "tier":
      return directory.sets.get(target.id)?.memberIds ?? [];
    case "people":
      return target.userIds;
  }
}

/** The people a value reaches, in order. */
export function tickedIds(
  who: TaskWho | null,
  directory: WhoDirectory,
): string[] {
  if (!who) return [];
  if (who.kind === "person") return [who.userId];
  return targetMemberIds(who.target, directory);
}

/** How many people a value reaches. */
function whoCount(who: TaskWho | null, directory: WhoDirectory): number {
  return tickedIds(who, directory).length;
}

/** A person's name, or the shared fallback for one not on the roster. */
export function personName(userId: string, directory: WhoDirectory): string {
  return directory.byId.get(userId)?.name ?? memberLabel(null, userId);
}

function firstNames(ids: readonly string[], directory: WhoDirectory): string[] {
  return ids.map((id) => {
    const name = personName(id, directory);
    return name.split(/\s+/)[0] || name;
  });
}

/**
 * The name of the tier, role or group a task is from (`followed_by`, #5473),
 * as the directory reads it, or null for none or an entry it can't parse.
 */
export function followerName(
  entry: string | null | undefined,
  directory: WhoDirectory,
): string | null {
  const parsed = parseTaskFollower(entry);
  return parsed ? setName(parsed.kind, parsed.id, directory) : null;
}

/** A set's name, or the words for one the picker hasn't read. */
function setName(
  kind: "role" | "group" | "tier",
  id: string,
  directory: WhoDirectory,
): string {
  return (
    directory.sets.get(id)?.name ??
    (kind === "role"
      ? "a role"
      : kind === "tier"
        ? "a tier"
        : "a class or major")
  );
}

/**
 * The pick in a few words, for a trigger or the form's row: "Sam Lee",
 * "Everyone in Recruitment Committee", "Shawn, Sam and Jimmy", "Someone in
 * Philanthropy", "Anyone in the chapter". `null` for nobody.
 */
export function whoLabel(
  who: TaskWho | null,
  directory: WhoDirectory,
): string | null {
  if (!who) return null;
  if (who.kind === "person") return personName(who.userId, directory);
  const { target } = who;
  const each = who.kind === "each";
  switch (target.kind) {
    case "chapter":
      return each ? TASK_AUDIENCE_COPY.everyone : TASK_AUDIENCE_COPY.anyone;
    case "role":
    case "group":
    case "tier": {
      const name = setName(target.kind, target.id, directory);
      return each
        ? TASK_AUDIENCE_COPY.everyoneIn(name)
        : TASK_AUDIENCE_COPY.someoneIn(name);
    }
    case "people": {
      const names = firstNames(target.userIds, directory);
      return each
        ? TASK_AUDIENCE_COPY.peopleNames(names)
        : TASK_AUDIENCE_COPY.someoneAmong(names);
    }
  }
}

/** The line under the mode: how many get a copy, or may claim it. */
export function whoHint(
  who: TaskWho | null,
  directory: WhoDirectory,
): string | null {
  if (!who || who.kind === "person") return null;
  // Whom "everyone" means isn't known without the roles: no number then.
  if (who.target.kind === "chapter" && !directory.everyoneKnown) return null;
  const count = whoCount(who, directory);
  return who.kind === "someone"
    ? TASK_AUDIENCE_COPY.someoneHint(count)
    : TASK_AUDIENCE_COPY.eachHint(count);
}
