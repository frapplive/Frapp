/**
 * A failed update in the desktop shell, sent to Sentry from here (#6595): the
 * shell has no error reporting of its own, so it holds its last failure and
 * this page asks for it (`takeUpdateProblem` on the bridge). The shape is
 * `UpdateProblem` in `apps/desktop/src/shared/update-report.ts`.
 */
import type * as SentryModule from "@sentry/nextjs";

export type DesktopUpdateProblem = {
  kind: "check" | "download" | "install" | "quiet-restart";
  runningVersion: string;
  offeredVersion: string | null;
  message: string;
  at: number;
};

const KINDS = new Set(["check", "download", "install", "quiet-restart"]);

/** The shell's answer as a problem, or `null` for none or anything malformed. */
export function parseDesktopUpdateProblem(value: unknown): DesktopUpdateProblem | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.kind !== "string" || !KINDS.has(v.kind)) return null;
  if (typeof v.runningVersion !== "string" || typeof v.message !== "string") return null;
  if (v.offeredVersion !== null && typeof v.offeredVersion !== "string") return null;
  if (typeof v.at !== "number" || !Number.isFinite(v.at)) return null;
  return {
    kind: v.kind as DesktopUpdateProblem["kind"],
    runningVersion: v.runningVersion,
    offeredVersion: v.offeredVersion,
    message: v.message,
    at: v.at,
  };
}

const WHAT_FAILED: Record<DesktopUpdateProblem["kind"], string> = {
  check: "Desktop app update check failed",
  download: "Desktop app update download failed",
  install: "Desktop app update install failed",
  "quiet-restart": "Desktop app quiet restart did not install the update",
};

/**
 * One Sentry event for the failure. Grouped by step and offered version, so
 * every copy that fails the same release lands in one issue, and the message
 * says what went wrong. The page's own `desktop.version` and
 * `desktop.platform` tags ride along.
 */
export function reportDesktopUpdateProblem(
  problem: DesktopUpdateProblem,
  sentry: Pick<typeof SentryModule, "captureMessage">,
): void {
  sentry.captureMessage(`${WHAT_FAILED[problem.kind]}: ${problem.message}`, {
    level: "warning",
    fingerprint: ["desktop-update", problem.kind, problem.offeredVersion ?? "none"],
    tags: {
      "desktop.update.kind": problem.kind,
      "desktop.update.running": problem.runningVersion,
      "desktop.update.offered": problem.offeredVersion ?? "none",
      // A tag, not `extra`: the scrubber drops `extra` (`sentry-scrubbing.ts`).
      // The event's own time is when the page sent it, which can be later.
      "desktop.update.failed_at": new Date(problem.at).toISOString(),
    },
  });
}
