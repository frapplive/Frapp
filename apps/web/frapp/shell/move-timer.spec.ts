// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { isMovingKey } from "./move-timer";

function key(init: KeyboardEventInit, target: HTMLElement): KeyboardEvent {
  const event = new KeyboardEvent("keydown", init);
  Object.defineProperty(event, "target", { value: target });
  return event;
}

describe("isMovingKey (#7604)", () => {
  const button = document.createElement("button");
  const field = document.createElement("input");
  const box = document.createElement("textarea");

  it("takes Enter and Space on a control", () => {
    expect(isMovingKey(key({ key: "Enter" }, button))).toBe(true);
    expect(isMovingKey(key({ key: " " }, button))).toBe(true);
  });

  it("leaves Space and Enter typed into a field, and plain letters", () => {
    expect(isMovingKey(key({ key: " " }, field))).toBe(false);
    expect(isMovingKey(key({ key: "Enter" }, box))).toBe(false);
    expect(isMovingKey(key({ key: "a" }, button))).toBe(false);
  });

  it("takes Enter in one line of text, which sends it", () => {
    expect(isMovingKey(key({ key: "Enter" }, field))).toBe(true);
  });

  it("takes a shortcut", () => {
    expect(isMovingKey(key({ key: "k", metaKey: true }, field))).toBe(true);
  });
});
