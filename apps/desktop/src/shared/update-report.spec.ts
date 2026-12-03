import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  cleanUpdateMessage,
  createUpdateProblemQueue,
  isNewerVersion,
  parseReportedKeys,
  REMEMBERED_REPORTS,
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

  it("takes it out where JSON doubled its backslashes too", () => {
    expect(
      cleanUpdateMessage('not signed: "Path": "C:\\\\Users\\\\sam\\\\AppData\\\\x.exe"', "C:\\Users\\sam"),
    ).toBe('not signed: "Path": "~\\\\AppData\\\\x.exe"');
  });

  it("leaves a message alone when the home folder is the root", () => {
    expect(cleanUpdateMessage("/tmp/x failed", "/")).toBe("/tmp/x failed");
  });

  it("keeps only the first line, so an HTTP error's address and headers stay behind", () => {
    const http =
      '404 Not Found\n"method: GET url: https://storage.example/x.exe?X-Goog-Signature=abc"\n\nHeaders: {"date":"Wed, 03 Dec 2026 09:00:00 GMT"}';
    expect(cleanUpdateMessage(http, "/home/sam")).toBe("404 Not Found");
    expect(cleanUpdateMessage("\n  \nnet::ERR_INTERNET_DISCONNECTED", "/home/sam")).toBe(
      "net::ERR_INTERNET_DISCONNECTED",
    );
  });

  it("drops an address's query, where a signature can be", () => {
    expect(cleanUpdateMessage("ERR at https://storage.example/x.exe?X-Goog-Signature=abc now", "/home/sam")).toBe(
      "ERR at https://storage.example/x.exe now",
    );
  });

  it("fills an empty message and cuts a long one", () => {
    expect(cleanUpdateMessage("  ", "/home/sam")).toBe("Unknown error");
    const long = cleanUpdateMessage("a".repeat(2000), "/home/sam");
    expect(long).toHaveLength(300);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("isNewerVersion", () => {
  it("compares each part as a number", () => {
    expect(isNewerVersion("0.1.3038", "0.1.3000")).toBe(true);
    expect(isNewerVersion("0.1.10", "0.1.9")).toBe(true);
    expect(isNewerVersion("0.2.0", "0.1.3050")).toBe(true);
    expect(isNewerVersion("0.1.3000", "0.1.3000")).toBe(false);
    expect(isNewerVersion("0.1.3038", "0.1.3050")).toBe(false);
    expect(isNewerVersion("x", "0.1.0")).toBe(false);
  });
});

describe("parseReportedKeys", () => {
  it("reads the saved list, and nothing from a missing or broken file", () => {
    expect(parseReportedKeys('["a","b"]')).toEqual(["a", "b"]);
    expect(parseReportedKeys('["a",3]')).toEqual(["a"]);
    for (const raw of [null, undefined, "", "nope", "{}"]) expect(parseReportedKeys(raw)).toEqual([]);
  });
});

describe("the web app's copy of the kinds", () => {
  it("names every kind the shell hands over, or the page drops it", () => {
    // One app can't import the other, so each spells the kinds out.
    const web = readFileSync(join(__dirname, "../../../web/lib/desktop/update-problem.ts"), "utf8");
    const kinds: UpdateProblem["kind"][] = ["check", "download", "install", "quiet-restart"];
    const declared = /export type UpdateProblemKind = ([^;]+);/.exec(
      readFileSync(join(__dirname, "update-report.ts"), "utf8"),
    )?.[1];
    expect(declared).toBe(kinds.map((kind) => `"${kind}"`).join(" | "));
    const webKinds = /const KINDS = new Set\(\[([^\]]+)\]\)/.exec(web)?.[1];
    expect(webKinds).toBe(kinds.map((kind) => `"${kind}"`).join(", "));
  });
});

describe("createUpdateProblemQueue", () => {
  it("hands a failure over once and saves what it handed over", () => {
    const saved: string[][] = [];
    const queue = createUpdateProblemQueue({ reportedKeys: [], save: (keys) => saved.push(keys) });
    expect(queue.take()).toBeNull();
    queue.record(problem());
    expect(queue.take()).toEqual(problem());
    expect(queue.take()).toBeNull();
    expect(saved).toEqual([[updateProblemKey(problem())]]);
  });

  it("doesn't report a retry that fails the same way, even at another time", () => {
    const queue = createUpdateProblemQueue({ reportedKeys: [], save: () => {} });
    queue.record(problem());
    queue.take();
    queue.record(problem({ at: 99 }));
    expect(queue.take()).toBeNull();
  });

  it("doesn't report what an earlier launch already reported", () => {
    const quiet = problem({ kind: "quiet-restart", message: "Restarted to install 0.1.3038 and came back on 0.1.3000" });
    const queue = createUpdateProblemQueue({ reportedKeys: [updateProblemKey(quiet)], save: () => {} });
    queue.record({ ...quiet, at: 500 });
    expect(queue.take()).toBeNull();
  });

  it("reports a different failure, and keeps only the newest waiting", () => {
    const queue = createUpdateProblemQueue({ reportedKeys: [], save: () => {} });
    queue.record(problem());
    queue.take();
    queue.record(problem({ kind: "check", offeredVersion: null, message: "net::ERR_INTERNET_DISCONNECTED" }));
    queue.record(problem({ kind: "install", message: "code signature invalid" }));
    expect(queue.take()?.kind).toBe("install");
    expect(queue.take()).toBeNull();
  });

  it("sends two failures that take turns once each", () => {
    const a = problem({ kind: "quiet-restart", message: "Restarted to install 0.1.3038 and came back on 0.1.3000" });
    const b = problem({ kind: "check", offeredVersion: null, message: "404 Not Found" });
    const queue = createUpdateProblemQueue({ reportedKeys: [], save: () => {} });
    for (let round = 0; round < 3; round++) {
      queue.record(a);
      const first = queue.take();
      queue.record(b);
      const second = queue.take();
      expect([first, second]).toEqual(round === 0 ? [a, b] : [null, null]);
    }
  });

  it("forgets the oldest once it remembers enough", () => {
    let saved: string[] = [];
    const queue = createUpdateProblemQueue({ reportedKeys: [], save: (keys) => (saved = keys) });
    for (let i = 0; i <= REMEMBERED_REPORTS; i++) {
      queue.record(problem({ message: `error ${i}` }));
      queue.take();
    }
    expect(saved).toHaveLength(REMEMBERED_REPORTS);
    expect(saved[0]).toBe(updateProblemKey(problem({ message: "error 1" })));
  });
});
