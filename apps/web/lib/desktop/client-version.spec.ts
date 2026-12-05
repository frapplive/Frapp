// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { desktopClientVersion } from "./client-version";

function inShell(bridge: Record<string, unknown>) {
  (window as { frappDesktop?: unknown }).frappDesktop = {
    openExternal: async () => true,
    ...bridge,
  };
}

afterEach(() => {
  delete (window as { frappDesktop?: unknown }).frappDesktop;
  vi.unstubAllGlobals();
});

describe("desktopClientVersion (#6611)", () => {
  it("is undefined in a browser", () => {
    expect(desktopClientVersion()).toBeUndefined();
  });

  it.each([
    ["darwin", "desktop-mac/0.4.1"],
    ["win32", "desktop-windows/0.4.1"],
    ["linux", "desktop-linux/0.4.1"],
  ])("names a shell on %s and its version", (platform, header) => {
    inShell({ version: "0.4.1", platform });
    expect(desktopClientVersion()).toBe(header);
  });

  it("reads the computer from the browser engine when an older shell doesn't say", () => {
    inShell({ version: "0.1.3061" });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/38",
    });
    expect(desktopClientVersion()).toBe("desktop-windows/0.1.3061");
  });

  it.each([
    ["no version", { platform: "darwin" }],
    ["an empty version", { version: "", platform: "darwin" }],
    ["a pre-release version", { version: "0.4.1-beta.1", platform: "darwin" }],
    [
      "a leading zero the API refuses",
      { version: "0.01.3", platform: "darwin" },
    ],
    ["four parts", { version: "0.4.1.2", platform: "darwin" }],
  ])("sends nothing for a shell with %s", (_label, bridge) => {
    inShell(bridge);
    expect(desktopClientVersion()).toBeUndefined();
  });
});
