import { describe, expect, it } from "vitest";
import { closeAction, closeQuestion, parseCloseChoice, serializeCloseChoice } from "./close-choice";

describe("parseCloseChoice", () => {
  it("reads a saved answer", () => {
    expect(parseCloseChoice(serializeCloseChoice("quit"))).toBe("quit");
    expect(parseCloseChoice(serializeCloseChoice("keep"))).toBe("keep");
  });

  it("treats a missing or damaged file as no answer yet", () => {
    expect(parseCloseChoice(null)).toBeNull();
    expect(parseCloseChoice("{")).toBeNull();
    expect(parseCloseChoice("null")).toBeNull();
    expect(parseCloseChoice(JSON.stringify({ onClose: "maybe" }))).toBeNull();
  });
});

describe("closeAction", () => {
  it("asks the first time on Windows and Linux", () => {
    expect(closeAction(null, "win32")).toBe("ask");
    expect(closeAction(null, "linux")).toBe("ask");
  });

  it("follows the saved answer", () => {
    expect(closeAction("quit", "win32")).toBe("quit");
    expect(closeAction("keep", "win32")).toBe("away");
    expect(closeAction("quit", "linux")).toBe("quit");
  });

  it("keeps the Dock convention on macOS", () => {
    expect(closeAction(null, "darwin")).toBe("away");
    expect(closeAction("quit", "darwin")).toBe("away");
  });
});

describe("closeQuestion", () => {
  it("puts Keep running first, so Esc keeps the app running", () => {
    expect(closeQuestion("Frapp", "win32").buttons).toEqual(["Keep running", "Quit"]);
    expect(closeQuestion("Frapp", "win32").detail).toContain("by the clock");
    expect(closeQuestion("Frapp", "linux").detail).toContain("in the tray");
  });
});
