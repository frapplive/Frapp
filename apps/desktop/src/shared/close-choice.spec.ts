import { describe, expect, it } from "vitest";
import { closeAction, closeQuestion, parseCloseSettings, serializeCloseSettings } from "./close-choice";

describe("parseCloseSettings", () => {
  it("reads a saved answer and switch", () => {
    const saved = { choice: "quit", keepOnTaskbar: true } as const;
    expect(parseCloseSettings(serializeCloseSettings(saved))).toEqual(saved);
    const kept = { choice: "keep", keepOnTaskbar: false } as const;
    expect(parseCloseSettings(serializeCloseSettings(kept))).toEqual(kept);
  });

  it("keeps the switch before the first-close question is answered", () => {
    const early = { choice: null, keepOnTaskbar: true };
    expect(parseCloseSettings(serializeCloseSettings(early))).toEqual(early);
  });

  it("reads a file written before the taskbar switch existed as the tray", () => {
    expect(parseCloseSettings(JSON.stringify({ onClose: "keep" }))).toEqual({
      choice: "keep",
      keepOnTaskbar: false,
    });
  });

  it("treats a missing or damaged file as no answer yet and the tray", () => {
    const none = { choice: null, keepOnTaskbar: false };
    expect(parseCloseSettings(null)).toEqual(none);
    expect(parseCloseSettings("{")).toEqual(none);
    expect(parseCloseSettings("null")).toEqual(none);
    expect(parseCloseSettings(JSON.stringify({ onClose: "maybe", keepOnTaskbar: "yes" }))).toEqual(none);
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
    expect(closeQuestion("Frapp", "win32").detail).toContain("by the clock opens it again");
    expect(closeQuestion("Frapp", "linux").detail).toContain("in the tray");
  });
});
