/**
 * What a page hands to the next one when the app reloads itself while its
 * member is away (`apps/web/frapp/new-version/`): small things only memory
 * holds, such as a card's picks, that would otherwise hold every new version
 * back or be lost to it. Each store says so once, beside itself. Words and
 * files a member hasn't sent don't belong here: those stop the reload
 * (`unsaved-work.ts`).
 *
 * It waits in the tab's own storage for the moment between the two pages and
 * is deleted as the next one starts, so it never outlives the reload.
 *
 * The page that reads it is a newer version than the one that wrote it. Give
 * a carrier a new name when what it hands on changes shape.
 */
const KEY = "frapp.carried";

/** Longer than any reload takes; anything older was left by something else. */
const LASTS_MS = 60_000;

interface Carrier {
  /** What to hand on, as JSON, or `undefined` for nothing. */
  take: () => unknown;
  /** What the last page handed on. Called at most once, before the first draw. */
  give: (value: unknown) => void;
}

const carriers = new Map<string, Carrier>();
let arrived: Record<string, unknown> | null = null;

function store(): Storage | null {
  try {
    return typeof window === "undefined"
      ? null
      : (window.sessionStorage ?? null);
  } catch {
    return null;
  }
}

function whatArrived(): Record<string, unknown> {
  if (arrived) return arrived;
  arrived = {};
  try {
    const raw = store()?.getItem(KEY);
    if (raw) {
      store()?.removeItem(KEY);
      const { at, values } = JSON.parse(raw) as {
        at: number;
        values: Record<string, unknown>;
      };
      if (Date.now() - at <= LASTS_MS) arrived = values;
    }
  } catch {
    // Unreadable: the page starts without it, as after any other load.
  }
  return arrived;
}

export function carriesOver(name: string, carrier: Carrier): void {
  carriers.set(name, carrier);
  const values = whatArrived();
  if (!(name in values)) return;
  const value = values[name];
  delete values[name];
  carrier.give(value);
}

/** Writes down what every store hands on. Call right before the reload. */
export function carryOver(): void {
  const values: Record<string, unknown> = {};
  for (const [name, { take }] of carriers) {
    const value = take();
    if (value !== undefined) values[name] = value;
  }
  try {
    store()?.setItem(KEY, JSON.stringify({ at: Date.now(), values }));
  } catch {
    // A full or refused store: the next page starts without it.
  }
}
