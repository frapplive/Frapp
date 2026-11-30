import {
  ROLE_COLOR_PALETTE,
  roleColor,
  type RoleColorHex,
  type RoleColorKey,
} from "./role-colors";

/**
 * The hues an event type may wear (#5311): the role palette
 * (`ROLE_COLOR_PALETTE`) less the four that already name a kind on the screens
 * a type's hue is drawn on. Sky is an event with no type (and the Events kind
 * on Notifications), green a task, violet a poll or a form, rose a birthday
 * (`CALENDAR_KIND_HUE`). `spec/ui/design-system/foundations.md` § A place's
 * hue: a hue never names two things on one screen.
 *
 * In the palette's order, which is the order an unpicked type takes them in.
 */
export const EVENT_TYPE_HUE_KEYS = [
  "orange",
  "periwinkle",
  "teal",
  "lime",
  "sand",
  "slate",
] as const satisfies readonly RoleColorKey[];

/** The six hues as stored (`#RRGGBB`), as the API validates them. */
export const EVENT_TYPE_HUES: readonly RoleColorHex[] =
  EVENT_TYPE_HUE_KEYS.map(roleColor);

const BY_UPPER = new Map<string, RoleColorHex>(
  EVENT_TYPE_HUES.map((hex) => [hex.toUpperCase(), hex]),
);

/** The stored hex as the list spells it, or null for anything else. */
export function eventTypeHueOrNull(value: unknown): RoleColorHex | null {
  return typeof value === "string"
    ? (BY_UPPER.get(value.toUpperCase()) ?? null)
    : null;
}

/** A hue's name for a label ("Teal"), or null for one off the list. */
export function eventTypeHueLabel(value: string | null): string | null {
  const hex = eventTypeHueOrNull(value);
  return hex
    ? (ROLE_COLOR_PALETTE.find((swatch) => swatch.hex === hex)?.label ?? null)
    : null;
}

/** What a type needs for its hue: its id and the colour it stores. */
export interface EventTypeHueSource {
  id: string;
  color?: string | null;
}

/**
 * Each type's hue, by id, for a chapter's types in list order (#5311).
 *
 * A picked hue is kept. A type with none takes the first of
 * {@link EVENT_TYPE_HUES} no type in the list wears yet, in list order, so a
 * chapter's first six types never share one and a new type gets the next
 * unused hue without anything being stored. Past six they repeat, from the
 * start of the list. Deterministic, so web and the phone agree.
 */
export function eventTypeHues(
  types: readonly EventTypeHueSource[],
): Map<string, RoleColorHex> {
  const hues = new Map<string, RoleColorHex>();
  const taken = new Set<RoleColorHex>();
  for (const type of types) {
    const picked = eventTypeHueOrNull(type.color);
    if (picked) {
      hues.set(type.id, picked);
      taken.add(picked);
    }
  }
  const free = EVENT_TYPE_HUES.filter((hex) => !taken.has(hex));
  let next = 0;
  for (const type of types) {
    if (hues.has(type.id)) continue;
    const hex =
      next < free.length
        ? free[next]
        : EVENT_TYPE_HUES[(next - free.length) % EVENT_TYPE_HUES.length];
    if (hex) hues.set(type.id, hex);
    next += 1;
  }
  return hues;
}
