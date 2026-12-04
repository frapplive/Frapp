import { isEveryoneRole } from "./everyone-role";
import { roleColor, roleColorOrNull, type RoleColorKey } from "./role-colors";

/**
 * The order a role with no colour of its own takes the palette's hues in
 * (#6744, Winston 2026-12-03: "not enough colors … makes it tough to see and
 * differentiate them quickly").
 *
 * All ten of `ROLE_COLOR_PALETTE`, spread so the swatches that read alike sit
 * far apart: the palette's own order puts Rose beside Violet, Periwinkle
 * beside Sky and Sand beside Slate, so a list taking them in palette order
 * would give neighbouring roles look-alike dots. Here each of those pairs is
 * at least three steps apart. `role-hues.spec.ts` holds it to the palette.
 */
export const ROLE_HUE_ORDER = [
  "orange",
  "sky",
  "violet",
  "lime",
  "teal",
  "rose",
  "sand",
  "periwinkle",
  "green",
  "slate",
] as const satisfies readonly RoleColorKey[];

const ORDERED_HEXES: readonly string[] = ROLE_HUE_ORDER.map((key) =>
  roleColor(key),
);

/** What a role, tier or group needs for its hue: its id and stored colour. */
export interface RoleHueSource {
  id: string;
  color?: string | null;
}

/** A role as {@link chapterRoleHues} orders it. */
export interface ChapterHueRole extends RoleHueSource {
  name: string;
  display_order: number;
  tier_id?: string | null;
  /** A Non-chapter business role, listed after the rest (#4958). */
  self_assignable?: boolean;
  system_key?: string | null;
}

/** A tier as {@link chapterRoleHues} orders it: 1 is highest. */
export interface HueTier {
  id: string;
  position: number;
}

/** Code-point order, the same on Node, every browser and Hermes. */
function byCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * A chapter's roles in the order the Roles list draws them, which is the
 * order hues are derived in, so neighbours on screen are neighbours in the
 * derivation: each tier's roles, highest tier first, then the roles outside
 * the tiers, then the roles members pick themselves; inside each, the
 * officers' `display_order`, then the name by code point (never
 * `localeCompare`, whose order changes with the reader's locale).
 */
export function rolesInHueOrder<T extends ChapterHueRole>(
  roles: readonly T[],
  tiers: readonly HueTier[],
): T[] {
  const rank = new Map(
    [...tiers]
      .sort((a, b) => a.position - b.position)
      .map((tier, index) => [tier.id, index]),
  );
  const listOf = (role: T) => {
    const tier = role.tier_id ? rank.get(role.tier_id) : undefined;
    if (tier !== undefined) return tier;
    return rank.size + (role.self_assignable ? 1 : 0);
  };
  return [...roles].sort(
    (a, b) =>
      listOf(a) - listOf(b) ||
      a.display_order - b.display_order ||
      byCodePoint(a.name, b.name),
  );
}

/**
 * Each row's colour, by id, for a sequence in list order (#6744), mirroring
 * how an event type with none takes one (`eventTypeHues`).
 *
 * - A stored colour any client paints (`roleColorOrNull`) is kept. One that
 *   doesn't paint counts as none.
 * - A row with none takes the first hue of {@link ROLE_HUE_ORDER} no row in the
 *   list wears yet, picked or derived, so rows never share a hue while the
 *   palette lasts, and a new one gets the next unused hue with nothing stored.
 * - Past that they repeat, in {@link ROLE_HUE_ORDER}, skipping the hue of the
 *   row before and the row after, so neighbours still read apart.
 *
 * Display only: nothing derived is ever stored. Deterministic, so web, the
 * phone and the API agree.
 */
export function roleHues(
  sequence: readonly RoleHueSource[],
): Map<string, string> {
  const hues = new Map<string, string>();
  const stored = sequence.map((row) => roleColorOrNull(row.color));
  const taken = new Set<string>();
  sequence.forEach((row, index) => {
    const hex = stored[index];
    if (hex) {
      hues.set(row.id, hex);
      taken.add(hex.toUpperCase());
    }
  });
  let repeat = 0;
  let previous: string | null = null;
  sequence.forEach((row, index) => {
    const own = stored[index];
    if (own) {
      previous = own;
      return;
    }
    const free = ORDERED_HEXES.find((hex) => !taken.has(hex.toUpperCase()));
    let hex: string;
    if (free) {
      hex = free;
    } else {
      const next = stored[index + 1]?.toUpperCase() ?? null;
      const prev = previous?.toUpperCase() ?? null;
      let pick = ORDERED_HEXES[repeat % ORDERED_HEXES.length]!;
      for (let step = 0; step < ORDERED_HEXES.length; step += 1) {
        const candidate =
          ORDERED_HEXES[(repeat + step) % ORDERED_HEXES.length]!;
        const upper = candidate.toUpperCase();
        if (upper !== prev && upper !== next) {
          pick = candidate;
          repeat += step;
          break;
        }
      }
      repeat += 1;
      hex = pick;
    }
    hues.set(row.id, hex);
    taken.add(hex.toUpperCase());
    previous = hex;
  });
  return hues;
}

/**
 * Every role's colour in a chapter (#6744): its own, else one derived in the
 * Roles list's order ({@link rolesInHueOrder}, {@link roleHues}). The one rule
 * both apps' role lists and pickers and the API's `@` list use, so a role
 * wears one colour everywhere.
 *
 * The Everyone role takes no derived hue: it is the whole chapter, not one
 * role (its `@everyone` row is neutral too), and leaving it out keeps a hue
 * for the rest. One it stores, and that paints, is still kept.
 */
export function chapterRoleHues(
  roles: readonly ChapterHueRole[],
  tiers: readonly HueTier[],
): Map<string, string> {
  return roleHues(
    rolesInHueOrder(
      roles.filter(
        (role) => !isEveryoneRole(role) || roleColorOrNull(role.color) !== null,
      ),
      tiers,
    ),
  );
}

/**
 * Hues for rows listed after the roles (the `@` list's tiers and groups),
 * avoiding the roles' hues, without moving any role's: `roleHues` over the
 * roles as already painted, then `rows`, keeping only `rows`' results.
 */
export function huesAfterRoles(
  roleHueMap: ReadonlyMap<string, string>,
  rows: readonly RoleHueSource[],
): Map<string, string> {
  const painted = [...roleHueMap].map(([id, color]) => ({ id, color }));
  const all = roleHues([...painted, ...rows]);
  return new Map(
    rows.flatMap((row) => {
      const hex = all.get(row.id);
      return hex ? [[row.id, hex] as const] : [];
    }),
  );
}
