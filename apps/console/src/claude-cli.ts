/**
 * The official Claude CLI on the console's machine, one sign-in per Claude
 * account (#7467 step 0). Anthropic keeps a subscription's sign-in to Claude
 * Code and claude.ai (terms, Feb 2026), so the console never runs an OAuth
 * client of its own: the CLI signs in, holds the tokens in its own config
 * directory, and renews them. The console only drives it and reads two
 * things back:
 *
 *   - `claude auth status --json`: which account is signed in;
 *   - the account's usage meter, `GET https://api.anthropic.com/api/oauth/usage`
 *     with the CLI's access token (proven per account on 2026-12-07, #7347).
 *
 * Signing in: `claude auth login` prints a link and then reads the code the
 * claude.ai page shows from its standard input, with or without a terminal
 * (tried 2026-12-08 on CLI 2.1.339, as far as the link and the prompt). The
 * console starts it, shows the account's person the link, and writes the code they paste
 * to it. The token never leaves the machine and is never shown, logged or
 * stored in the database; the CLI keeps it, unsealed, in the account's own
 * directory under the service's state directory.
 *
 * Step 0 proved the sign-in and the meter read on Admin (2026-12-09). `auth
 * status` does not renew an expired token (both accounts stopped reading at
 * its 8-hour expiry), so the meter renews it ahead of time (`renew`).
 */

import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";

/** Where the CLI is and where each account's sign-in lives. Both are set by the machine (scripts/gcp/console/console.service). */
export interface CliPlace {
  /** The CLI: the pinned native program the machine script installs. Null where it is not installed. */
  cli: string | null;
  /** The directory each account's config directory goes under; the console's service may write only there. */
  home: string;
}

/** One entry of the meter's `limits`. */
export interface MeterLimit {
  kind: string;
  percent: number;
  resetsAt: string | null;
  model: string | null;
}

export const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
/** The header the meter answers to (proven 2026-12-07). */
export const USAGE_BETA = "oauth-2025-04-20";
/** How long a started sign-in waits for its code before it is ended. */
export const SIGN_IN_MINUTES = 10;
/** The sign-in link, once whitespace after it shows it is whole: a link cut between two reads is not taken. */
const LINK = /https:\/\/claude\.ai\/oauth\/authorize\S+(?=\s)/;
/** How long a CLI that was asked to stop gets to finish writing its files before it is killed. */
const GRACE_MS = 5_000;

export class CliProblem extends Error {}

/**
 * An account's own config directory: its GitHub id, its label kept to safe characters so a person can find it, and
 * a hash of the exact label, so two labels that read the same once made safe ("Max 1", "max.1") never share one.
 */
export function configDir(place: Pick<CliPlace, "home">, account: { githubId: number; label: string }): string {
  const slug = account.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "account";
  const exact = createHash("sha256").update(account.label).digest("hex").slice(0, 8);
  return join(place.home, `${account.githubId}-${slug}-${exact}`);
}

/** Stops a child: asked first, so a CLI writing its sign-in can finish the file, then killed. */
function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  }, GRACE_MS).unref();
}

/** The meter's answer as the console reads it: every entry of `limits`, and nothing else. */
export function parseMeter(body: unknown): MeterLimit[] {
  const limits = (body as { limits?: unknown } | null)?.limits;
  if (!Array.isArray(limits)) throw new CliProblem("The usage meter's answer has no limits.");
  return limits.flatMap((entry: unknown) => {
    const one = (entry ?? {}) as Record<string, unknown>;
    if (typeof one.kind !== "string" || typeof one.percent !== "number") return [];
    const model = ((one.scope ?? {}) as Record<string, unknown>).model;
    return [{ kind: one.kind, percent: one.percent, resetsAt: typeof one.resets_at === "string" ? one.resets_at : null, model: typeof model === "string" ? model : null }];
  });
}

/** How long before its token's expiry the console starts asking the CLI to renew a sign-in (the CLI renews only near expiry). */
export const RENEW_AHEAD_MS = 5 * 60_000;

/** How long after the one-turn prompt failed to renew a sign-in it is tried again: each spends a little usage. */
export const RENEW_RETRY_MS = 15 * 60_000;

/** A cloud session id no account has, in the CLI's own id shape: sending to it needs a signed-in request, and is refused as not found. */
const NO_SESSION = "session_01" + "1".repeat(22);

/** What renewed a sign-in: the refused cloud send, the one-turn prompt, or nothing did. */
export type Renewal = "cloud" | "prompt" | "none";

/** The parts of the CLI's stored sign-in the console reads: the token to read the meter with, its expiry and its scopes. */
async function stored(dir: string): Promise<{ token: string; expiresAt: string | null; scopes: string[] } | null> {
  let text: string;
  try {
    text = await readFile(join(dir, ".credentials.json"), "utf8");
  } catch {
    return null;
  }
  // The file holds the token: a parse error's message would quote it, so it is never passed on.
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new CliProblem("The stored sign-in could not be read (the CLI may be writing it). Check again in a moment.");
  }
  const oauth = ((parsed ?? {}) as { claudeAiOauth?: Record<string, unknown> }).claudeAiOauth;
  if (!oauth || typeof oauth.accessToken !== "string") return null;
  const expires = typeof oauth.expiresAt === "number" && Number.isFinite(new Date(oauth.expiresAt).getTime()) ? new Date(oauth.expiresAt).toISOString() : null;
  const scopes = Array.isArray(oauth.scopes) ? oauth.scopes.filter((scope): scope is string => typeof scope === "string") : [];
  return { token: oauth.accessToken, expiresAt: expires, scopes };
}

export function createCli(place: CliPlace, fetcher: typeof fetch = fetch) {
  /** Sign-ins waiting for their code, by config directory. One per account at a time. */
  const waiting = new Map<string, { child: ChildProcess; timer: NodeJS.Timeout; output: () => string }>();

  // The CLI is pinned by the machine script, so it never updates itself, and it sends nothing it does not need to.
  /**
   * One CLI run on an account's sign-in at a time: a renewal (`renew`) writes the stored sign-in, so a sign-in's Finish
   * while the meter reader renews the same account waits for it instead of racing it.
   */
  const turns = new Map<string, Promise<unknown>>();
  const inTurn = <T>(dir: string, work: () => Promise<T>): Promise<T> => {
    const before = turns.get(dir) ?? Promise.resolve();
    const mine = before.then(work, work);
    const settled = mine.catch(() => undefined);
    turns.set(dir, settled);
    void settled.then(() => {
      if (turns.get(dir) === settled) turns.delete(dir);
    });
    return mine;
  };

  const env = (dir: string) => ({ PATH: "/usr/bin:/bin", HOME: dir, CLAUDE_CONFIG_DIR: dir, NO_COLOR: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1" });

  /** One read of the meter with the CLI's token. Any refusal is a CliProblem that names the status, never the token. */
  const readMeter = async (token: string): Promise<MeterLimit[]> => {
    let response: Response;
    try {
      response = await fetcher(USAGE_URL, { headers: { Authorization: `Bearer ${token}`, "anthropic-beta": USAGE_BETA, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    } catch (error) {
      // Only the error's name: a fetch error's message can carry the request, and the request carries the token.
      throw new CliProblem(`The usage meter could not be reached (${error instanceof Error ? error.name : "error"}).`);
    }
    if (!response.ok) throw new CliProblem(`The usage meter answered HTTP ${response.status}.`);
    return parseMeter(await response.json().catch(() => null));
  };

  /**
   * Renews an account's sign-in as its token runs out. The CLI renews its stored token only when it makes a request to
   * Anthropic while the token is at or near its expiry: `auth status` makes none, and both accounts' meters stopped
   * reading 8 hours after their sign-in (2026-12-09, console.account_meters). Each round inside `RENEW_AHEAD_MS` first
   * sends to a cloud session that does not exist, which needs a signed-in request and is refused (unproven on the
   * machine until a `claude_renewed` row says `cloud`). Only once the token has expired and that did not renew it, a
   * one-turn prompt on the smallest model with no tools and no MCP servers runs, in the account's own directory: it
   * spends a little of the account's usage, so at most once per `RENEW_RETRY_MS`. Each is judged only by the stored
   * expiry moving later. Null: nothing to say yet (not expired, or the prompt was tried lately).
   */
  const renew = async (dir: string, before: string): Promise<Renewal | null> => {
    const moved = async () => {
      const after = await stored(dir);
      return !!after?.expiresAt && after.expiresAt > before;
    };
    await run(dir, ["-p", "renew", "--cloud", NO_SESSION, "--output-format", "json"], 60, dir);
    if (await moved()) return "cloud";
    if (new Date(before).getTime() > Date.now()) return null;
    const tried = renewTried.get(dir);
    if (tried && Date.now() - tried < RENEW_RETRY_MS) return null;
    renewTried.set(dir, Date.now());
    await run(dir, ["-p", "Reply with OK.", "--model", "haiku", "--max-turns", "1", "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--output-format", "json"], 60, dir);
    if (await moved()) {
      renewTried.delete(dir);
      return "prompt";
    }
    return "none";
  };
  const renewTried = new Map<string, number>();

  const need = () => {
    if (!place.cli) throw new CliProblem("The Claude CLI is not installed on this machine. Run the machine script again (docs/guides/developer-console.md, Rebuilding the machine).");
    return place.cli;
  };

  /**
   * Runs the CLI to its end and gives back its standard output and its exit. Standard error is kept apart, so a
   * warning on it never spoils an answer in JSON. A non-zero exit is the caller's to judge: `auth status` says
   * who is signed in and exits 1 when nobody is.
   */
  const run = (dir: string, args: readonly string[], seconds = 30, cwd?: string) =>
    new Promise<{ code: number | null; out: string; err: string }>((resolve, reject) => {
      const child = spawn(need(), [...args], { env: env(dir), stdio: ["ignore", "pipe", "pipe"], ...(cwd ? { cwd } : {}) });
      let out = "";
      let err = "";
      child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
      child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
      let settled = false;
      const settle = (code: number | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ code, out, err });
      };
      // Stopped at its time; and should a process it left behind keep the output open, so that it never closes, the run
      // still ends: an account's turn (`inTurn`) and the meter reader's round wait on it.
      const timer = setTimeout(() => {
        stop(child);
        setTimeout(() => settle(null), GRACE_MS + 1000).unref();
      }, seconds * 1000);
      child.on("error", (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new CliProblem(`The Claude CLI could not start: ${error.message}`));
      });
      child.on("close", (code) => settle(code));
    });

  const end = (dir: string) => {
    const open = waiting.get(dir);
    if (!open) return;
    clearTimeout(open.timer);
    stop(open.child);
    waiting.delete(dir);
  };

  return {
    installed: () => place.cli !== null,

    /** Starts `claude auth login` for the account and gives back the link to open. A sign-in already waiting for it is ended first. */
    async begin(account: { githubId: number; label: string }): Promise<string> {
      const cli = need();
      const dir = configDir(place, account);
      try {
        await mkdir(dir, { recursive: true, mode: 0o700 });
      } catch (error) {
        throw new CliProblem(`The account's sign-in directory could not be made: ${error instanceof Error ? error.message : String(error)}`);
      }
      end(dir);
      const child = spawn(cli, ["auth", "login", "--claudeai"], { env: env(dir), stdio: ["pipe", "pipe", "pipe"] });
      // A write to a CLI that has just ended fails on the pipe; the sign-in's own end says what happened.
      child.stdin?.on("error", () => {});
      let out = "";
      const timer = setTimeout(() => end(dir), SIGN_IN_MINUTES * 60_000);
      waiting.set(dir, { child, timer, output: () => out });
      return new Promise<string>((resolve, reject) => {
        const give = setTimeout(() => {
          end(dir);
          reject(new CliProblem(`claude auth login showed no sign-in link: ${out.trim().slice(-300)}`));
        }, 30_000);
        const read = (chunk: Buffer) => {
          out += chunk.toString();
          const link = LINK.exec(out)?.[0];
          if (link) {
            clearTimeout(give);
            resolve(link);
          }
        };
        child.stdout?.on("data", read);
        child.stderr?.on("data", read);
        child.on("error", (error) => {
          clearTimeout(give);
          end(dir);
          reject(new CliProblem(`The Claude CLI could not start: ${error.message}`));
        });
        child.on("close", () => {
          clearTimeout(give);
          if (waiting.get(dir)?.child === child) {
            clearTimeout(timer);
            waiting.delete(dir);
          }
          reject(new CliProblem(`claude auth login ended before showing a link: ${out.trim().slice(-300)}`));
        });
      });
    },

    /** Hands the pasted code to the waiting sign-in and waits for it to end. */
    async finish(account: { githubId: number; label: string }, code: string): Promise<void> {
      const dir = configDir(place, account);
      const open = waiting.get(dir);
      if (!open || open.child.exitCode !== null || open.child.signalCode !== null) throw new CliProblem("No sign-in is waiting for this account. Start it again.");
      const clean = code.trim();
      if (!clean || /\s/.test(clean)) throw new CliProblem("Paste the code exactly as the claude.ai page shows it.");
      // Taken off the waiting list before the code is sent: a second Finish finds none, and never writes to the ended pipe.
      clearTimeout(open.timer);
      waiting.delete(dir);
      const before = open.output().length;
      // In the account's turn: the CLI writes the stored sign-in as it ends, which the meter reader's renewal must not race.
      await inTurn(dir, () => new Promise<void>((resolve, reject) => {
        const give = setTimeout(() => {
          stop(open.child);
          reject(new CliProblem(`The sign-in did not end within a minute: ${open.output().slice(before).trim().slice(-300)}`));
        }, 60_000);
        open.child.once("close", (exit) => {
          clearTimeout(give);
          if (exit === 0) resolve();
          else reject(new CliProblem(`The sign-in was refused: ${open.output().slice(before).trim().slice(-300)}`));
        });
        open.child.stdin?.end(`${clean}\n`);
      }));
    },

    /**
     * The account's meter, or null when it has no sign-in. A token near or past its expiry is first renewed through
     * the CLI (`renew`); a meter that still refuses says so.
     */
    async meter(account: { githubId: number; label: string }, onRenew?: (how: Renewal) => void): Promise<MeterLimit[] | null> {
      const dir = configDir(place, account);
      const held = await inTurn(dir, async () => {
        const now = await stored(dir);
        if (!now?.expiresAt || new Date(now.expiresAt).getTime() - Date.now() > RENEW_AHEAD_MS) return now;
        const how = await renew(dir, now.expiresAt);
        if (how) onRenew?.(how);
        return stored(dir);
      });
      return held ? readMeter(held.token) : null;
    },

    /** The email of the Claude account signed in, as `claude auth status --json` says it; null when it says none. */
    async email(account: { githubId: number; label: string }): Promise<string | null> {
      const dir = configDir(place, account);
      const said = await inTurn(dir, () => run(dir, ["auth", "status", "--json"]));
      try {
        const email = ((JSON.parse(said.out) ?? {}) as { email?: unknown }).email;
        return typeof email === "string" && email ? email : null;
      } catch {
        return null;
      }
    },

    /** True while the account's sign-in is kept on this machine; asked in the account's turn, so it waits on a Disconnect under way. */
    async signedIn(account: { githubId: number; label: string }): Promise<boolean> {
      const dir = configDir(place, account);
      // A sign-in the CLI is writing as we read counts as kept.
      return inTurn(dir, () => stored(dir).then((one) => one !== null, () => true));
    },

    /** Removes the account's stored sign-in from this machine, and ends a sign-in waiting for its code. Nothing is left to read. */
    async forget(account: { githubId: number; label: string }): Promise<void> {
      const dir = configDir(place, account);
      end(dir);
      await inTurn(dir, () => rm(dir, { recursive: true, force: true }));
    },
  };
}

export type Cli = ReturnType<typeof createCli>;

/**
 * The CLI as the machine sets it up (scripts/gcp/console-machine.sh, console.service): `CONSOLE_CLAUDE_CLI`
 * names the program and `STATE_DIRECTORY` the one directory the service may write. Without them (a laptop,
 * a test) the console says the CLI is not installed.
 */
export function cliFromEnv(env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): Cli {
  const state = env.STATE_DIRECTORY?.split(":")[0] || null;
  return createCli({ cli: env.CONSOLE_CLAUDE_CLI && state ? env.CONSOLE_CLAUDE_CLI : null, home: join(state ?? "/nonexistent", "claude") }, fetcher);
}
