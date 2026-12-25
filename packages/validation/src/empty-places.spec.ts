import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EMPTY_PLACES, type EmptyPlaceShown } from "./empty-places";

const places = Object.entries(EMPTY_PLACES) as [string, EmptyPlaceShown][];

/** What each empty place shows (#9088). */
describe("EMPTY_PLACES", () => {
  it("names a picture there is, and no picture goes unused", () => {
    const drawings = readdirSync(
      join(__dirname, "../../theme/src/art/empty"),
    )
      .filter((file) => !/^index\.ts$|\.spec\.ts$/.test(file))
      .map((file) => file.replace(/\.ts$/, ""));
    expect([...new Set(places.map(([, shown]) => shown.art))].sort()).toEqual(
      drawings.sort(),
    );
  });

  it.each(places)("%s's line is short, and not narration", (_, { line }) => {
    // One line of a phone's screen, or two at most.
    expect(line.length).toBeLessThanOrEqual(40);
    expect(line).toMatch(/[.?!]$/);
    // What a page is for, or what to press, is the page's own to show.
    expect(line).not.toMatch(
      /\b(yours? will|will (show|appear|land)|here you|tap|click|press)\b/i,
    );
  });
});
