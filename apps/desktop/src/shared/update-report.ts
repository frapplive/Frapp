/**
 * An update that failed, as the shell hands it to the web app to report
 * (#6595). The shell carries no error reporting of its own: the web app it
 * shows already sends to Sentry, with the `desktop.*` tags, so the shell keeps
 * the last failure and the page asks for it over the bridge
 * (`takeUpdateProblem` in `bridge.ts`).
 *
 * Only a build that updates itself (`updatesSupported`) ever records one, so
 * an unsigned build sends nothing.
 */
import type { UpdateState } from "./update-policy";

export type UpdateProblemKind = "check" | "download" | "install" | "quiet-restart";

export type UpdateProblem = {
  kind: UpdateProblemKind;
  /** The version running when it failed. */
  runningVersion: string;
  /** The version that was being downloaded or installed, when one was. */
  offeredVersion: string | null;
  /** What went wrong, with the member's home folder taken out. */
  message: string;
  /** When it failed, in milliseconds since 1970. */
  at: number;
};

/** Long enough for any electron-updater first line. */
const MAX_MESSAGE = 300;

/**
 * Which step failed, read from where the updater was when the `error` event
 * came. `ready` is macOS refusing a downloaded update at install time.
 */
export function updateProblemFor(
  state: UpdateState,
): { kind: UpdateProblemKind; offeredVersion: string | null } {
  switch (state.kind) {
    case "downloading":
      return { kind: "download", offeredVersion: state.version };
    case "ready":
      return { kind: "install", offeredVersion: state.version };
    default:
      return { kind: "check", offeredVersion: null };
  }
}

/**
 * The error's first line, without the member's home folder, which names their
 * account on the computer (a download path such as
 * `C:\Users\<name>\AppData\Local\...`), and cut to a sane length.
 *
 * Only the first line: electron-updater's HTTP errors go on with the request
 * address (for a download, a freshly signed link) and the response headers,
 * which change on every request. Kept, they would make every retry look new
 * and send a signed link to Sentry. The first line names the failure
 * ("404 Not Found", "net::ERR_INTERNET_DISCONNECTED", "sha512 checksum
 * mismatch ...").
 */
export function cleanUpdateMessage(message: string, home: string): string {
  let cleaned = message.split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
  if (home.length > 1) {
    // Also as JSON writes it, doubled, which Windows signature errors use.
    for (const form of [home.replaceAll("\\", "\\\\"), home]) cleaned = cleaned.split(form).join("~");
  }
  // An address's query can carry a signature; the address itself is enough.
  cleaned = cleaned.replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, "$1");
  cleaned = cleaned.trim() || "Unknown error";
  return cleaned.length > MAX_MESSAGE ? `${cleaned.slice(0, MAX_MESSAGE - 1)}…` : cleaned;
}

/**
 * Whether version `a` is newer than `b`, both "major.minor.patch". A quiet
 * restart's mark outlives the version it was for when the app reaches a
 * newer one another way, and then nothing failed.
 */
export function isNewerVersion(a: string, b: string): boolean {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (Number.isNaN(x) || Number.isNaN(y)) return false;
    if (x !== y) return x > y;
  }
  return false;
}

/**
 * What makes two failures the same one. A failure the app already reported is
 * not reported again when the next check, every few hours, fails the same
 * way, nor when a launch finds the same quiet install still not taken.
 */
export function updateProblemKey(problem: UpdateProblem): string {
  return [problem.kind, problem.runningVersion, problem.offeredVersion ?? "", problem.message].join("\n");
}

/** How many reported failures the app remembers. */
export const REMEMBERED_REPORTS = 20;

/** The keys the app reported, from its file; nothing when it can't be read. */
export function parseReportedKeys(raw: string | null | undefined): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "");
    return Array.isArray(value) ? value.filter((key): key is string => typeof key === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The failure waiting for the page to report, if any. It holds one: a newer
 * failure replaces one not yet taken, since the newest says the most about why
 * a copy is behind. `reportedKeys` are the failures already handed over (the
 * last `REMEMBERED_REPORTS`), read back from disk at launch so a restart
 * doesn't report one twice, and two failures that take turns are each sent
 * once; `save` writes the list.
 */
export function createUpdateProblemQueue(options: {
  reportedKeys: string[];
  save: (keys: string[]) => void;
}): { record(problem: UpdateProblem): void; take(): UpdateProblem | null } {
  let reported = options.reportedKeys.slice(-REMEMBERED_REPORTS);
  let pending: UpdateProblem | null = null;
  return {
    record(problem) {
      if (reported.includes(updateProblemKey(problem))) return;
      pending = problem;
    },
    take() {
      const problem = pending;
      if (problem === null) return null;
      pending = null;
      reported = [...reported, updateProblemKey(problem)].slice(-REMEMBERED_REPORTS);
      options.save(reported);
      return problem;
    },
  };
}
