import type { HouseCommand, HouseEvent } from "@repo/house-scene/view";

/**
 * The page the phone draws the house in (`packages/house-scene`), built by
 * `scripts/build-house-page.cjs`. Null where it hasn't been built (a test).
 */
export function housePage(): string | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const page = require("./house-page.generated") as { HOUSE_PAGE?: string };
    return page.HOUSE_PAGE ?? null;
  } catch {
    return null;
  }
}

/**
 * The address the page is given as its own. It is never fetched: `.invalid`
 * never resolves (RFC 2606), and the WebView refuses every navigation.
 */
export const HOUSE_BASE_URL = "https://house.frapp.invalid/";

/** The script that hands the page some commands. */
export function houseScript(commands: readonly HouseCommand[]): string {
  const list = commands.map((command) => JSON.stringify(command)).join(",");
  // iOS logs a warning for a script whose last value it can't pass back.
  return `window.house&&window.house(${list});true;`;
}

const EVENTS: ReadonlySet<string> = new Set<HouseEvent["type"]>([
  "ready",
  "drawn",
  "settled",
  "pace",
  "failed",
]);

/** What the page said, or null for anything it never sends. */
export function readHouseEvent(data: string): HouseEvent | null {
  try {
    const event = JSON.parse(data) as HouseEvent | null;
    return event && EVENTS.has(event.type) ? event : null;
  } catch {
    return null;
  }
}
