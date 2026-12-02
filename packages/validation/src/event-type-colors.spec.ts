import { describe, expect, it } from "vitest";
import {
  EVENT_TYPE_COLOR_KEYS,
  eventTypeColorKeyOrNull,
  nextEventTypeColorKey,
} from "./event-type-colors";

describe("EVENT_TYPE_COLOR_KEYS", () => {
  // Held to the tokens that draw each key in `@repo/theme`
  // (`event-type-color-keys.spec.ts` there): that package depends on this
  // one, so the check lives on its side.
  it("lists eight keys, each once", () => {
    expect(EVENT_TYPE_COLOR_KEYS).toHaveLength(8);
    expect(new Set(EVENT_TYPE_COLOR_KEYS).size).toBe(8);
  });

  it("fits the column's shape check", () => {
    for (const key of EVENT_TYPE_COLOR_KEYS) {
      expect(key).toMatch(/^[a-z]{1,24}$/);
    }
  });
});

describe("eventTypeColorKeyOrNull", () => {
  it("passes a key and refuses anything else", () => {
    expect(eventTypeColorKeyOrNull("teal")).toBe("teal");
    expect(eventTypeColorKeyOrNull("Teal")).toBeNull();
    expect(eventTypeColorKeyOrNull("periwinkle")).toBeNull();
    expect(eventTypeColorKeyOrNull("#4fd1c5")).toBeNull();
    expect(eventTypeColorKeyOrNull(null)).toBeNull();
    expect(eventTypeColorKeyOrNull(undefined)).toBeNull();
  });
});

describe("nextEventTypeColorKey", () => {
  it("starts a chapter on the first colour", () => {
    expect(nextEventTypeColorKey([])).toBe("amber");
  });

  it("gives the first eight types a colour each", () => {
    const worn: string[] = [];
    for (let i = 0; i < EVENT_TYPE_COLOR_KEYS.length; i += 1) {
      worn.push(nextEventTypeColorKey(worn));
    }
    expect(worn).toEqual([...EVENT_TYPE_COLOR_KEYS]);
  });

  it("skips a colour an officer already picked", () => {
    expect(nextEventTypeColorKey(["amber", "sky"])).toBe("coral");
  });

  it("takes back a colour a deleted type freed", () => {
    expect(nextEventTypeColorKey(["coral", "sky", "pink"])).toBe("amber");
  });

  it("fills in evenly once all eight are worn", () => {
    const all = [...EVENT_TYPE_COLOR_KEYS];
    expect(nextEventTypeColorKey(all)).toBe("amber");
    expect(nextEventTypeColorKey([...all, "amber"])).toBe("coral");
    expect(nextEventTypeColorKey([...all, "amber", "coral", "coral"])).toBe(
      "sky",
    );
  });

  it("ignores what isn't a key", () => {
    expect(nextEventTypeColorKey(["#F2994A", null, undefined, 3])).toBe(
      "amber",
    );
  });
});
