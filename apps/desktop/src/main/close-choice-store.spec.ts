import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The close settings file (#7808): each save keeps the other setting, and a
// file that can't be read is never overwritten. Electron stands in; the file is real.
const fake = vi.hoisted(() => ({ userData: "" }));
vi.mock("electron", () => ({ app: { getPath: () => fake.userData } }));

import {
  loadCloseChoice,
  loadCloseSettings,
  loadKeepOnTaskbar,
  saveCloseChoice,
  saveKeepOnTaskbar,
} from "./close-choice-store";

const file = (): string => path.join(fake.userData, "close-choice.json");

beforeEach(() => {
  fake.userData = fs.mkdtempSync(path.join(os.tmpdir(), "frapp-close-"));
});
afterEach(() => {
  fs.rmSync(fake.userData, { recursive: true, force: true });
});

describe("close-choice-store", () => {
  it("starts with no answer and the tray", () => {
    expect(loadCloseSettings()).toEqual({ choice: null, keepOnTaskbar: false });
  });

  it("keeps the taskbar switch when the first-close answer is saved", () => {
    saveKeepOnTaskbar(true);
    saveCloseChoice("keep");
    expect(loadCloseSettings()).toEqual({ choice: "keep", keepOnTaskbar: true });
  });

  it("keeps the first-close answer when the taskbar switch is saved", () => {
    saveCloseChoice("quit");
    saveKeepOnTaskbar(true);
    expect(loadCloseChoice()).toBe("quit");
    expect(loadKeepOnTaskbar()).toBe(true);
  });

  it("reads a file from before the switch as the tray", () => {
    fs.writeFileSync(file(), JSON.stringify({ onClose: "keep" }));
    expect(loadCloseSettings()).toEqual({ choice: "keep", keepOnTaskbar: false });
  });

  it("writes nothing over a file it can't read", () => {
    saveCloseChoice("quit");
    // An antivirus or backup tool holding the file for a moment.
    const busy = Object.assign(new Error("busy"), { code: "EBUSY" });
    const read = vi.spyOn(fs, "readFileSync").mockImplementationOnce(() => {
      throw busy;
    });
    saveKeepOnTaskbar(true);
    read.mockRestore();
    expect(loadCloseSettings()).toEqual({ choice: "quit", keepOnTaskbar: false });
  });
});
