import { describe, expect, it } from "vitest";
import {
  parseQuietRestartMark,
  parseUpdateChannel,
  QUIET_RESTART_FRESH_MS,
  readQuietRestart,
  restartsQuietly,
  setUpdateChannel,
  updateMenuItem,
  updatesSupported,
} from "./update-policy";

describe("parseUpdateChannel", () => {
  it("reads a saved beta opt-in", () => {
    expect(parseUpdateChannel("beta\n")).toBe("beta");
  });

  it("falls back to what every member gets for anything else", () => {
    for (const raw of [null, undefined, "", "latest", "nightly", "BETA"]) {
      expect(parseUpdateChannel(raw)).toBe("latest");
    }
  });
});

describe("updateMenuItem", () => {
  it("offers a check while nothing is happening", () => {
    expect(updateMenuItem({ kind: "idle" }, "Frapp Staging")).toEqual({
      label: "Check for Updates…",
      enabled: true,
      action: "check",
    });
  });

  it("shows progress without a second click to make", () => {
    expect(updateMenuItem({ kind: "checking" }, "Frapp Staging")).toMatchObject({
      enabled: false,
      action: null,
    });
    expect(updateMenuItem({ kind: "downloading", version: "0.2.0" }, "Frapp Staging")).toEqual({
      label: "Downloading Frapp Staging 0.2.0…",
      enabled: false,
      action: null,
    });
  });

  it("offers the restart once the update is on disk", () => {
    expect(updateMenuItem({ kind: "ready", version: "0.2.0" }, "Frapp Staging")).toEqual({
      label: "Restart to Update to 0.2.0",
      enabled: true,
      action: "restart",
    });
  });
});

describe("a downloaded update installing by itself (#6593)", () => {
  const ready = { kind: "ready", version: "0.1.3100" } as const;

  it("restarts only while the window is closed, and never mid-download", () => {
    expect(restartsQuietly({ state: ready, windowHidden: true, failedVersion: null })).toBe(true);
    expect(restartsQuietly({ state: ready, windowHidden: false, failedVersion: null })).toBe(false);
    expect(
      restartsQuietly({ state: { kind: "downloading", version: "0.1.3100" }, windowHidden: true, failedVersion: null }),
    ).toBe(false);
    expect(restartsQuietly({ state: { kind: "idle" }, windowHidden: true, failedVersion: null })).toBe(false);
  });

  it("does not try again a version whose quiet install failed, but does the next one", () => {
    expect(restartsQuietly({ state: ready, windowHidden: true, failedVersion: "0.1.3100" })).toBe(false);
    expect(restartsQuietly({ state: ready, windowHidden: true, failedVersion: "0.1.3099" })).toBe(true);
  });

  it("comes back hidden, and knows whether the install worked", () => {
    const mark = { at: 1_000_000, version: "0.1.3100" };
    expect(readQuietRestart({ mark, now: 1_030_000, runningVersion: "0.1.3100" })).toEqual({
      hidden: true,
      failedVersion: null,
    });
    // Still the old version: the install failed, and a launch by hand long after shows its window.
    expect(
      readQuietRestart({ mark, now: 1_000_000 + QUIET_RESTART_FRESH_MS, runningVersion: "0.1.3038" }),
    ).toEqual({ hidden: false, failedVersion: "0.1.3100" });
    expect(readQuietRestart({ mark: null, now: 5, runningVersion: "0.1.3038" })).toEqual({
      hidden: false,
      failedVersion: null,
    });
    // A clock set back is not a fresh mark.
    expect(readQuietRestart({ mark, now: 999_000, runningVersion: "0.1.3100" }).hidden).toBe(false);
  });

  it("reads only a mark it wrote", () => {
    expect(parseQuietRestartMark('{"at":5,"version":"0.1.2"}')).toEqual({ at: 5, version: "0.1.2" });
    for (const raw of [null, "", "nope", "null", "{}", '{"at":"5","version":"0.1.2"}', '{"at":5}']) {
      expect(parseQuietRestartMark(raw)).toBeNull();
    }
  });
});

describe("updatesSupported", () => {
  const release = { isPackaged: true, hasUpdateConfig: true, isAppImage: false };

  it("is the released Mac and Windows apps, and the Linux app as an AppImage", () => {
    expect(updatesSupported({ ...release, platform: "darwin" })).toBe(true);
    expect(updatesSupported({ ...release, platform: "win32" })).toBe(true);
    // The unpacked folder, or any other Linux package, has no one file to replace.
    expect(updatesSupported({ ...release, platform: "linux" })).toBe(false);
    expect(
      updatesSupported({ ...release, platform: "linux", isAppImage: true }),
    ).toBe(true);
    expect(
      updatesSupported({
        ...release,
        platform: "linux",
        isAppImage: true,
        hasUpdateConfig: false,
      }),
    ).toBe(false);
    expect(updatesSupported({ ...release, platform: "freebsd" })).toBe(false);
    expect(
      updatesSupported({ ...release, isPackaged: false, platform: "darwin" }),
    ).toBe(false);
  });

  it("is never a build with no update address, which is every unsigned one", () => {
    expect(
      updatesSupported({
        ...release,
        hasUpdateConfig: false,
        platform: "win32",
      }),
    ).toBe(false);
    expect(
      updatesSupported({
        ...release,
        hasUpdateConfig: false,
        platform: "darwin",
      }),
    ).toBe(false);
  });
});

describe("setUpdateChannel", () => {
  it("leaves downgrades off, though the library turns them on with every channel change", () => {
    // electron-updater's own behaviour: setting a channel allows downgrades.
    const updater = {
      allowDowngrade: false,
      current: null as string | null,
      get channel(): string | null {
        return this.current;
      },
      set channel(value: string | null) {
        this.current = value;
        this.allowDowngrade = true;
      },
    };
    setUpdateChannel(updater, "beta");
    expect(updater.channel).toBe("beta");
    expect(updater.allowDowngrade).toBe(false);
    setUpdateChannel(updater, "latest");
    expect(updater.channel).toBe("latest");
    expect(updater.allowDowngrade).toBe(false);
  });
});
