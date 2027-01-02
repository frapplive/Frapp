/**
 * What a name card says (`@repo/ui`'s `name-card`), yours and a member's, on
 * both apps: the line under the name, how they are right now, and their roles.
 */
import { PERSON_COLOURS, type PersonColour } from "@repo/theme/paper";
import { NEW_MEMBER_ROLE_SYSTEM_KEY, isBaseRole } from "@repo/validation";
import { DIRECTORY_WORDS as WORDS } from "./directory-page";
import { cutChips } from "./member-assignments";
import { memberHashIndex } from "./member-avatar-color";
import { MEMBER_STATUS_TONE, type MemberStatus } from "./member-status";
import { OWN_PROFILE_WORDS } from "./own-profile";
import { presenceLabel, type PresenceStatus } from "./presence-status";

/**
 * The color someone's card is cut from: the one behind their letters
 * everywhere else, so a photo doesn't change it.
 */
export const nameCardColour = (userId: string): PersonColour =>
  PERSON_COLOURS[memberHashIndex(userId, PERSON_COLOURS.length)]!;

/**
 * The line under a name on its card, yours or a member's: the nickname the
 * chapter knows them by, that they are an alumnus, or what they study, then
 * the year they graduate ("Economics, 2028"). A year alone says whose it is
 * ("Class of 2028"). `null` with nothing to say.
 */
export function nameCardLine(input: {
  nickname?: string | null;
  isAlumni?: boolean | null;
  major?: string | null;
  year?: number | null;
}): string | null {
  const first = input.nickname
    ? WORDS.goesBy(input.nickname)
    : input.isAlumni
      ? WORDS.alumni
      : input.major?.trim();
  if (!input.year) return first || null;
  return first ? `${first}, ${input.year}` : WORDS.classOf(input.year);
}

/** A role's chip on a name card. */
export type NameCardRole = {
  id: string;
  name: string;
  color: string | null;
  system_key?: string | null;
};

/**
 * The roles worth a chip. Actives says nothing on a page about one of them,
 * and an alumnus's line already says it. A new member's stays.
 */
function chipRoles(held: readonly NameCardRole[]): NameCardRole[] {
  return held.filter(
    (role) =>
      !isBaseRole(role) || role.system_key === NEW_MEMBER_ROLE_SYSTEM_KEY,
  );
}

/** What the last chip on a name card does: folds the rest in or out, or adds. */
export type NameCardMore = { label: string; does: "open" | "fold" | "add" };

/**
 * The chips on a member's card: their roles, highest first, the rest folded
 * behind "2 more". An officer on a member with no base role yet reads that
 * first, and Add role last where they may give one.
 */
export function memberCardRoles(input: {
  held: readonly NameCardRole[];
  open: boolean;
  missingBase: boolean;
  canAdd: boolean;
}): { roles: NameCardRole[]; more: NameCardMore | null } {
  const { open, missingBase, canAdd } = input;
  const held = chipRoles(input.held);
  if (missingBase && canAdd) {
    return {
      roles: [NO_BASE_ROLE, ...held],
      more: { label: WORDS.addRole, does: "add" },
    };
  }
  const cut = cutChips(held, open);
  return {
    roles: missingBase ? [NO_BASE_ROLE, ...cut.shown] : cut.shown,
    more: cut.toggle
      ? cut.toggle.expands
        ? { label: WORDS.moreRoles(cut.hidden), does: "open" }
        : { label: WORDS.fewerRoles, does: "fold" }
      : null,
  };
}

const NO_BASE_ROLE: NameCardRole = {
  id: "none",
  name: WORDS.noBaseRoleYet,
  color: null,
};

/** How a status reads on a name card: its words, and its dot's tone. */
export type NameCardStatus = {
  word: string;
  tone: "ok" | "warn" | "bad" | "faint";
};

/**
 * A member's status on their card: a running timeout first, then their own
 * line, then the word for how they are ("Online"). `null` until the
 * chapter's presence is known, so nobody reads as Offline while it connects,
 * and for an alumnus who isn't here, whom nobody expects to be.
 */
export function memberCardStatus(input: {
  timedOut: string | null;
  status: PresenceStatus | null;
  line: string | null;
  isAlumni?: boolean | null;
}): NameCardStatus | null {
  const { timedOut, status, line } = input;
  if (timedOut) return { word: timedOut, tone: "bad" };
  if (status === null) return line ? { word: line, tone: "faint" } : null;
  if (input.isAlumni && status === "offline" && !line) return null;
  return {
    word: line ?? presenceLabel(status),
    tone: status === "offline" ? "faint" : MEMBER_STATUS_TONE[status],
  };
}

/**
 * The chips on your own card: the first few roles, then "2 more" for the
 * rest, which a press lists. With none, Add role for someone who may give
 * themselves one. `opens` is whether a press has anything more to show.
 */
export function ownCardRoles(
  held: readonly NameCardRole[],
  canAdd: boolean,
): { roles: NameCardRole[]; more: string | null; opens: boolean } {
  const { shown, hidden } = cutChips(chipRoles(held), false);
  const more =
    hidden > 0
      ? WORDS.moreRoles(hidden)
      : shown.length === 0 && canAdd
        ? OWN_PROFILE_WORDS.addRole
        : null;
  return { roles: shown, more, opens: more !== null || canAdd };
}

/**
 * The same chips where the rest show in place, as web's Profile has them: the
 * last one folds them out, then adds a role for someone who may give
 * themselves one, or folds them in again.
 */
export function ownCardChips(input: {
  held: readonly NameCardRole[];
  open: boolean;
  canAdd: boolean;
}): { roles: NameCardRole[]; more: NameCardMore | null } {
  const { shown, hidden, toggle } = cutChips(chipRoles(input.held), input.open);
  if (toggle?.expands) {
    return {
      roles: shown,
      more: { label: WORDS.moreRoles(hidden), does: "open" },
    };
  }
  if (input.canAdd) {
    return {
      roles: shown,
      more: { label: OWN_PROFILE_WORDS.addRole, does: "add" },
    };
  }
  return {
    roles: shown,
    more: toggle ? { label: WORDS.fewerRoles, does: "fold" } : null,
  };
}

/** Your status on your own card: what it says, when that ends, and its dot. */
export function ownCardStatus(own: {
  status: MemberStatus | null;
  line: string;
  until: string | null;
}): NameCardStatus | null {
  if (!own.status) return null;
  return {
    word: own.until ? `${own.line} · ${own.until}` : own.line,
    tone: MEMBER_STATUS_TONE[own.status],
  };
}
