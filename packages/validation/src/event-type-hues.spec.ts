import { describe, expect, it } from "vitest";
import {
  EVENT_TYPE_HUE_KEYS,
  EVENT_TYPE_HUES,
  eventTypeHueLabel,
  eventTypeHueOrNull,
  eventTypeHues,
} from "./event-type-hues";
import { roleColor } from "./role-colors";

describe("EVENT_TYPE_HUES", () => {
  it("leaves out the hues that already name a kind", () => {
    for (const key of ["sky", "green", "violet", "rose"] as const) {
      expect(EVENT_TYPE_HUES).not.toContain(roleColor(key));
    }
    expect(EVENT_TYPE_HUES).toEqual(EVENT_TYPE_HUE_KEYS.map(roleColor));
  });
});

describe("eventTypeHueOrNull", () => {
  it("normalises a listed hue's case and refuses anything else", () => {
    expect(eventTypeHueOrNull("#f2994a")).toBe("#F2994A");
    expect(eventTypeHueOrNull(roleColor("sky"))).toBeNull();
    expect(eventTypeHueOrNull("#123456")).toBeNull();
    expect(eventTypeHueOrNull(null)).toBeNull();
  });

  it("names a hue", () => {
    expect(eventTypeHueLabel("#3DD6C4")).toBe("Teal");
    expect(eventTypeHueLabel(null)).toBeNull();
  });
});

describe("eventTypeHues", () => {
  it("gives unpicked types the hues in order", () => {
    const hues = eventTypeHues([{ id: "a" }, { id: "b" }, { id: "c" }]);
    expect([...hues.values()]).toEqual(EVENT_TYPE_HUES.slice(0, 3));
  });

  it("keeps a picked hue and skips it for the others", () => {
    const hues = eventTypeHues([
      { id: "a" },
      { id: "b", color: EVENT_TYPE_HUES[0] },
      { id: "c", color: null },
    ]);
    expect(hues.get("b")).toBe(EVENT_TYPE_HUES[0]);
    expect(hues.get("a")).toBe(EVENT_TYPE_HUES[1]);
    expect(hues.get("c")).toBe(EVENT_TYPE_HUES[2]);
  });

  it("ignores a stored colour off the list", () => {
    const hues = eventTypeHues([{ id: "a", color: roleColor("sky") }]);
    expect(hues.get("a")).toBe(EVENT_TYPE_HUES[0]);
  });

  it("repeats from the start past six", () => {
    const types = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}` }));
    const hues = eventTypeHues(types);
    expect(hues.get("t6")).toBe(EVENT_TYPE_HUES[0]);
    expect(hues.get("t7")).toBe(EVENT_TYPE_HUES[1]);
  });
});
