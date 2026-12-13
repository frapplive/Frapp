import { createContext, useContext, useMemo } from "react";
import {
  foldMentionName,
  mentionChipFilter,
  readRolePicks,
  roleColorOrNull,
  spacedMentionNames,
  type MentionChipRole,
  type MentionChipTargets,
  type MentionChipTest,
  type MentionRoleChip,
  type MentionRolePick,
} from "@repo/validation";

/**
 * Who a chat timeline's messages could have addressed: the chapter roster and
 * its role names (`useChapterRoster`, `useMentionRoles`). The thread screen
 * provides it once so a row needs no query of its own; a body rendered outside
 * one reads `null` and chips by the message's `mentions` alone.
 *
 * A subpath of its own (`@repo/hooks/mention-chips`) holding no query, so a
 * spec that mocks `@repo/hooks` whole still renders a message body.
 */
export const MentionChipTargetsContext =
  createContext<MentionChipTargets | null>(null);

const CHIP_NONE = (): boolean => false;
const CHIP_ALL = (): boolean => true;

/**
 * The spaced names for a roster-and-roles value, and the chip-everything test
 * that carries them, built once per value and shared by every row. A row
 * computing its own would scan the roster per message, and hand each imported
 * row a function of its own, so the roster landing would re-parse every body
 * in the channel (#2209).
 */
const BY_TARGETS = new WeakMap<
  MentionChipTargets,
  { names: readonly string[]; all: MentionChipTest }
>();

function namesFor(targets: MentionChipTargets | null) {
  if (!targets) return null;
  let entry = BY_TARGETS.get(targets);
  if (!entry) {
    const names = spacedMentionNames(targets.members, targets.roleNames);
    entry = {
      names,
      all: names.length > 0 ? withNames(CHIP_ALL, names) : CHIP_ALL,
    };
    BY_TARGETS.set(targets, entry);
  }
  return entry;
}

function withNames(
  test: (token: string) => boolean,
  names: readonly string[],
): MentionChipTest {
  return Object.assign((token: string) => test(token), { names });
}

/**
 * The chips a message's saved role picks draw (#7614), by each pick's label
 * folded: the role's name now, found by the pick's id, and its colour when
 * it paints one (`roleColorOrNull`). A role no longer in `roles` keeps the
 * saved label and no colour, so the chip still reads as a chip.
 */
export function roleChipsFor(
  picks: readonly MentionRolePick[],
  roles: readonly MentionChipRole[],
): Map<string, MentionRoleChip> {
  const byId = new Map(roles.map((role) => [role.role_id, role]));
  const chips = new Map<string, MentionRoleChip>();
  for (const pick of picks) {
    const key = foldMentionName(pick.label);
    if (!key || chips.has(key)) continue;
    const role = byId.get(pick.id);
    chips.set(key, {
      name: role?.name ?? pick.label,
      color: role ? roleColorOrNull(role.color) : null,
    });
  }
  return chips;
}

/** A message's saved role picks, keyed for the memo (`metadata.role_picks`). */
function rolePicksOf(metadata: unknown): MentionRolePick[] {
  if (!metadata || typeof metadata !== "object") return [];
  return readRolePicks((metadata as { role_picks?: unknown }).role_picks);
}

/**
 * Which of a message's `@`-tokens to paint as a mention chip, from the
 * message's resolved `mentions` and its kind (`mentionChipFilter`). Stable
 * while neither changes, so a memoized parse keyed on it re-runs only when it
 * must.
 *
 * The function carries the names that hold a space ("Winston Hewitt", #3825),
 * from the same roster and roles, so the body chips the whole name.
 */
export function useMentionChips(message: {
  mentions?: readonly string[] | null;
  kind?: string | null;
  _status?: string;
  /**
   * The message's metadata, whose `role_picks` (#7612) chip each picked
   * role whole, in its colour (#7614), where the targets carry `roles`.
   */
  metadata?: unknown;
}): MentionChipTest {
  const targets = useContext(MentionChipTargetsContext);
  const key = (message.mentions ?? []).join(",");
  // Only a provider that carries the roles by id draws picks (the new
  // look's `mentionTargets`); any other chips by name, as before #7614.
  const picks = targets?.roles ? rolePicksOf(message.metadata) : [];
  const pickKey = picks.map((pick) => `${pick.id}:${pick.label}`).join("\n");
  const base = useMentionChipsBy(targets, key, message.kind, message._status);
  return useMemo(() => {
    if (!pickKey || !targets?.roles) return base;
    const held = pickKey.split("\n").map((entry) => {
      const at = entry.indexOf(":");
      return {
        kind: "role" as const,
        id: entry.slice(0, at),
        label: entry.slice(at + 1),
      };
    });
    const roles = roleChipsFor(held, targets.roles);
    const labels = held.map((pick) => pick.label);
    const names = [
      ...(base.names ?? []),
      ...labels.filter((label) => /\s/.test(label)),
    ];
    return Object.assign(
      (token: string) => roles.has(foldMentionName(token)) || base(token),
      { names, roles },
    );
  }, [base, pickKey, targets]);
}

function useMentionChipsBy(
  targets: MentionChipTargets | null,
  key: string,
  kind: string | null | undefined,
  status: string | undefined,
): MentionChipTest {
  // An imported archive row resolves nobody by design, and the sender's own
  // row has no server answer until it is confirmed: both chip by token, as
  // every row did before 2026-11-07 (`mentionChipFilter`).
  const byToken =
    kind === "imported" || (status !== undefined && status !== "confirmed");
  return useMemo(() => {
    const shared = namesFor(targets);
    if (byToken) return shared?.all ?? CHIP_ALL;
    // Rows that pinged nobody share one function, so the roster or roles
    // landing does not re-parse every body in the channel (#2209).
    if (!key) return CHIP_NONE;
    return withNames(
      mentionChipFilter(key.split(","), targets),
      shared?.names ?? [],
    );
  }, [byToken, key, targets]);
}
