import { describe, expect, it } from "vitest";
import { EVENT_TYPE_COLOR_KEYS } from "@repo/validation";
import { eventTypeColor } from "./tokens";

// The API stores an event type's colour as one of `EVENT_TYPE_COLOR_KEYS`
// (`event_types.color_key`, #6449) and its contract lists them; these tokens
// give each key its value. A key in one list and not the other is a type the
// new tree can't draw, or a swatch the API refuses. The check sits here, not
// in `@repo/validation`, because this package depends on that one.
describe("eventTypeColor and the API's keys", () => {
  it("are the same eight, in the same order", () => {
    expect(Object.keys(eventTypeColor)).toEqual([...EVENT_TYPE_COLOR_KEYS]);
  });
});
