import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The updater's wiring for #6595: what reaches `takeProblem`, from which
// builds. Electron and electron-updater are stood in for; the files are real.
const fake = vi.hoisted(() => ({
  userData: "",
  version: "0.1.3000",
  isPackaged: true,
}));

const notifications = vi.hoisted(() => {
  const made: unknown[] = [];
  class Notification {
    static isSupported = () => true;
    constructor(options: unknown) {
      made.push(options);
    }
    on() {}
    show() {}
  }
  return { made, Notification };
});

vi.mock("electron", () => ({
  app: {
    getPath: () => fake.userData,
    getVersion: () => fake.version,
    getName: () => "Frapp Staging",
    get isPackaged() {
      return fake.isPackaged;
    },
  },
  // Supported, so a notification the updater raised would be caught.
  Notification: notifications.Notification,
}));

const updater = vi.hoisted(() => ({ current: null as null | (EventEmitter & Record<string, unknown>) }));
vi.mock("electron-updater", () => ({
  get autoUpdater() {
    return updater.current;
  },
}));

import { startUpdater } from "./updater";

let resources = "";
const originalResources = process.resourcesPath;

beforeEach(() => {
  vi.useFakeTimers();
  fake.userData = fs.mkdtempSync(path.join(os.tmpdir(), "frapp-updater-"));
  resources = fs.mkdtempSync(path.join(os.tmpdir(), "frapp-resources-"));
  fs.writeFileSync(path.join(resources, "app-update.yml"), "provider: generic\n");
  Object.defineProperty(process, "resourcesPath", { value: resources, configurable: true });
  vi.stubEnv("APPIMAGE", "/tmp/Frapp.AppImage");
  fake.isPackaged = true;
  fake.version = "0.1.3000";
  const emitter = new EventEmitter() as EventEmitter & Record<string, unknown>;
  emitter.checkForUpdates = vi.fn(() => Promise.resolve(null));
  emitter.downloadUpdate = vi.fn(() => Promise.resolve([]));
  emitter.quitAndInstall = vi.fn();
  updater.current = emitter;
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  Object.defineProperty(process, "resourcesPath", { value: originalResources, configurable: true });
  fs.rmSync(fake.userData, { recursive: true, force: true });
  fs.rmSync(resources, { recursive: true, force: true });
});

const start = (quietFailedVersion: string | null = null) =>
  startUpdater({ onChange: () => {}, beforeRestart: () => {}, windowHidden: () => false, quietFailedVersion });

describe("startUpdater's update problems (#6595)", () => {
  it("holds a failed download, naming both versions and the error's first line, and hands it over once", () => {
    const { takeProblem } = start();
    updater.current!.emit("update-available", { version: "0.1.3038" });
    updater.current!.emit("error", new Error('404 Not Found\n"method: GET url: https://x/y?sig=1"'));
    expect(takeProblem()).toMatchObject({
      kind: "download",
      runningVersion: "0.1.3000",
      offeredVersion: "0.1.3038",
      message: "404 Not Found",
    });
    expect(takeProblem()).toBeNull();
  });

  it("doesn't hand the same failure over again, even after a restart", () => {
    const first = start();
    updater.current!.emit("error", new Error("net::ERR_INTERNET_DISCONNECTED"));
    expect(first.takeProblem()?.kind).toBe("check");
    updater.current!.removeAllListeners();
    const second = start();
    updater.current!.emit("error", new Error("net::ERR_INTERNET_DISCONNECTED"));
    expect(second.takeProblem()).toBeNull();
  });

  it("reports a quiet restart that came back on the old version", () => {
    expect(start("0.1.3038").takeProblem()).toMatchObject({
      kind: "quiet-restart",
      runningVersion: "0.1.3000",
      offeredVersion: "0.1.3038",
    });
  });

  it("doesn't report a quiet-restart mark the app has since got past", () => {
    fake.version = "0.1.3050";
    expect(start("0.1.3038").takeProblem()).toBeNull();
  });

  it("holds nothing in a build that doesn't update itself", () => {
    fs.rmSync(path.join(resources, "app-update.yml"));
    const { takeProblem } = start("0.1.3038");
    // It doesn't even listen: nothing it could hold.
    expect(updater.current!.listenerCount("error")).toBe(0);
    expect(takeProblem()).toBeNull();
  });
});

describe("startUpdater's Restart to update (Paul, 2026-12-03)", () => {
  it("names the waiting version for the page, installs it on the page's press, and raises no notification", () => {
    notifications.made.length = 0;
    const { status, restart } = start();
    expect(status()).toEqual({ updates: true, ready: null, failing: false });
    // Nothing is waiting yet: a press does nothing.
    restart();
    expect(updater.current!.quitAndInstall).not.toHaveBeenCalled();
    updater.current!.emit("update-available", { version: "0.1.3120" });
    expect(status().ready).toBeNull();
    updater.current!.emit("update-downloaded", { version: "0.1.3120" });
    expect(status().ready).toBe("0.1.3120");
    expect(notifications.made).toEqual([]);
    restart();
    expect(updater.current!.quitAndInstall).toHaveBeenCalledTimes(1);
  });

  it("says updating is failing only after two failed tries in a row, and not after one that worked", () => {
    const { status } = start();
    updater.current!.emit("error", new Error("net::ERR_INTERNET_DISCONNECTED"));
    expect(status().failing).toBe(false);
    updater.current!.emit("error", new Error("net::ERR_INTERNET_DISCONNECTED"));
    expect(status().failing).toBe(true);
    updater.current!.emit("update-not-available", {});
    expect(status().failing).toBe(false);
  });

  it("tells the page a build that doesn't update itself", () => {
    fs.rmSync(path.join(resources, "app-update.yml"));
    expect(start().status()).toEqual({ updates: false, ready: null, failing: false });
  });
});
