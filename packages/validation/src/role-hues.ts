import {
  roleColor,
  roleColorOrNull,
  type RoleColorHex,
  type RoleColorKey,
} from "./role-colors";

/**
 * The order a role with no color of its own takes the palette's hues in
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

const ORDERED_HEXES: readonly RoleColorHex[] = ROLE_HUE_ORDER.map((key) =>
  roleColor(key),
);

/** What a role, tier or group needs for its hue: its id and stored colour. */
export interface RoleHueSource {
  id: string;
  color?: string | null;
}

/** A role as {@link rolesInHueOrder} sorts it. */
export interface OrderedRoleHueSource extends RoleHueSource {
  name: string;
  display_order: number;
}

/**
 * A chapter's roles in the one order every surface derives hues in: the
 * officers' list order (`display_order`), then by name, as the Roles list and
 * the API's mention list read them. Deriving over one order is what keeps a
 * role's colour the same on the Roles list, a picker and the `@` list.
 */
export function rolesInHueOrder<T extends OrderedRoleHueSource>(
  roles: readonly T[],
): T[] {
  return [...roles].sort(
    (a, b) => a.display_order - b.display_order || a.name.localeCompare(b.name),
  );
}

/**
 * Each row's colour, by id (#6744): a role's own, or one derived for a role
 * that has none, mirroring `eventTypeHues` (`spec/behavior/rbac.md`
 * § Roles: a role's colour).
 *
 * - A stored colour an officer picked is kept, whatever it is.
 * - A row with none takes the first hue of {@link ROLE_HUE_ORDER} no row in the
 *   list wears yet, picked or derived, so a chapter's roles never share a hue
 *   while the palette lasts, and a new role gets the next unused one with
 *   nothing stored.
 * - Past that they repeat, in {@link ROLE_HUE_ORDER}, skipping the hue of the
 *   row before and the row after, so neighbours still read apart.
 *
 * Pass roles first ({@link rolesInHueOrder}), then any tiers and groups the
 * list also shows: a role's hue then depends only on the roles, so it is the
 * same on a list that has tiers after it and one that doesn't. Display only:
 * nothing derived is ever stored. Deterministic, so web, the phone and the API
 * agree.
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
    const own = hues.get(row.id);
    if (stored[index] || own) {
      previous = own ?? null;
      return;
    }
    const free = ORDERED_HEXES.find((hex) => !taken.has(hex.toUpperCase()));
    let hex: string;
    if (free) {
      hex = free;
    } else {
      const next = stored[index + 1]?.toUpperCase() ?? null;
      const prev = previous?.toUpperCase() ?? null;
      let pick: string = ORDERED_HEXES[repeat % ORDERED_HEXES.length]!;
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
