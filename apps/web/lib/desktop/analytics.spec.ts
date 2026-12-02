// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { desktopAnalyticsProperties } from "./analytics";

afterEach(() => {
  delete (window as { frappDesktop?: unknown }).frappDesktop;
  vi.unstubAllGlobals();
});

describe("desktopAnalyticsProperties (#6614)", () => {
  it("is null in a browser", () => {
    expect(desktopAnalyticsProperties()).toBeNull();
  });

  it("names the client, the shell's version and its kind of computer", () => {
    (window as { frappDesktop?: unknown }).frappDesktop = {
      openExternal: async () => true,
      version: "0.1.3061",
    };
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/38",
    });
    expect(desktopAnalyticsProperties()).toEqual({
      client: "desktop",
      desktop_version: "0.1.3061",
      desktop_platform: "windows",
    });
  });
});
