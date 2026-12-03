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

/** Long enough for any electron-updater message, short enough for a tag line. */
const MAX_MESSAGE = 500;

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
 * The error's message without the member's home folder, which names their
 * account on the computer (a download path such as
 * `C:\Users\<name>\AppData\Local\...`), and cut to a sane length.
 */
export function cleanUpdateMessage(message: string, home: string): string {
  let cleaned = message;
  if (home.length > 1) cleaned = cleaned.split(home).join("~");
  cleaned = cleaned.trim() || "Unknown error";
  return cleaned.length > MAX_MESSAGE ? `${cleaned.slice(0, MAX_MESSAGE - 1)}…` : cleaned;
}

/**
 * What makes two failures the same one. A failure the app already reported is
 * not reported again when the next check, every few hours, fails the same
 * way, nor when a launch finds the same quiet install still not taken.
 */
export function updateProblemKey(problem: UpdateProblem): string {
  return [problem.kind, problem.runningVersion, problem.offeredVersion ?? "", problem.message].join("\n");
}

/**
 * The failure waiting for the page to report, if any. It holds one: a newer
 * failure replaces one not yet taken, since the newest says the most about why
 * a copy is behind. `reportedKey` is the last failure handed over, read back
 * from disk at launch so a restart doesn't report it twice; `save` writes it.
 */
export function createUpdateProblemQueue(options: {
  reportedKey: string | null;
  save: (key: string) => void;
}): { record(problem: UpdateProblem): void; take(): UpdateProblem | null } {
  let reportedKey = options.reportedKey;
  let pending: UpdateProblem | null = null;
  return {
    record(problem) {
      if (updateProblemKey(problem) === reportedKey) return;
      pending = problem;
    },
    take() {
      const problem = pending;
      if (problem === null) return null;
      pending = null;
      reportedKey = updateProblemKey(problem);
      options.save(reportedKey);
      return problem;
    },
  };
}
