import { describe, expect, it } from "vitest";
import {
  cleanUpdateMessage,
  createUpdateProblemQueue,
  updateProblemFor,
  updateProblemKey,
  type UpdateProblem,
} from "./update-report";

const problem = (over: Partial<UpdateProblem> = {}): UpdateProblem => ({
  kind: "download",
  runningVersion: "0.1.3000",
  offeredVersion: "0.1.3038",
  message: "sha512 checksum mismatch",
  at: 1,
  ...over,
});

describe("updateProblemFor", () => {
  it("names the step from where the updater was", () => {
    expect(updateProblemFor({ kind: "checking" })).toEqual({ kind: "check", offeredVersion: null });
    expect(updateProblemFor({ kind: "idle" })).toEqual({ kind: "check", offeredVersion: null });
    expect(updateProblemFor({ kind: "downloading", version: "0.2.0" })).toEqual({
      kind: "download",
      offeredVersion: "0.2.0",
    });
    expect(updateProblemFor({ kind: "ready", version: "0.2.0" })).toEqual({
      kind: "install",
      offeredVersion: "0.2.0",
    });
  });
});

describe("cleanUpdateMessage", () => {
  it("takes the member's home folder out of the message", () => {
    expect(
      cleanUpdateMessage(
        "EPERM: C:\\Users\\sam\\AppData\\Local\\frapp-updater\\x.exe and C:\\Users\\sam\\y",
        "C:\\Users\\sam",
      ),
    ).toBe("EPERM: ~\\AppData\\Local\\frapp-updater\\x.exe and ~\\y");
    expect(cleanUpdateMessage("/home/sam/.cache/x failed", "/home/sam")).toBe("~/.cache/x failed");
  });

  it("leaves a message alone when the home folder is the root", () => {
    expect(cleanUpdateMessage("/tmp/x failed", "/")).toBe("/tmp/x failed");
  });

  it("fills an empty message and cuts a long one", () => {
    expect(cleanUpdateMessage("  ", "/home/sam")).toBe("Unknown error");
    const long = cleanUpdateMessage("a".repeat(2000), "/home/sam");
    expect(long).toHaveLength(500);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("createUpdateProblemQueue", () => {
  it("hands a failure over once and saves what it handed over", () => {
    const saved: string[] = [];
    const queue = createUpdateProblemQueue({ reportedKey: null, save: (key) => saved.push(key) });
    expect(queue.take()).toBeNull();
    queue.record(problem());
    expect(queue.take()).toEqual(problem());
    expect(queue.take()).toBeNull();
    expect(saved).toEqual([updateProblemKey(problem())]);
  });

  it("doesn't report a retry that fails the same way, even at another time", () => {
    const queue = createUpdateProblemQueue({ reportedKey: null, save: () => {} });
    queue.record(problem());
    queue.take();
    queue.record(problem({ at: 99 }));
    expect(queue.take()).toBeNull();
  });

  it("doesn't report what an earlier launch already reported", () => {
    const quiet = problem({ kind: "quiet-restart", message: "Restarted to install 0.1.3038 and came back on 0.1.3000" });
    const queue = createUpdateProblemQueue({ reportedKey: updateProblemKey(quiet), save: () => {} });
    queue.record({ ...quiet, at: 500 });
    expect(queue.take()).toBeNull();
  });

  it("reports a different failure, and keeps only the newest waiting", () => {
    const queue = createUpdateProblemQueue({ reportedKey: null, save: () => {} });
    queue.record(problem());
    queue.take();
    queue.record(problem({ kind: "check", offeredVersion: null, message: "net::ERR_INTERNET_DISCONNECTED" }));
    queue.record(problem({ kind: "install", message: "code signature invalid" }));
    expect(queue.take()?.kind).toBe("install");
    expect(queue.take()).toBeNull();
  });
});
