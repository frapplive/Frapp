import { readFileSync } from "node:fs";

/** One account that may sign in. The id is what is checked; the login is for people. */
interface AllowedAccount {
  id: number;
  login: string;
  /** What the person is called on the tracker's "Asked by" lines, where the allowlist says. */
  name?: string;
}

export interface ConsoleConfig {
  /** Where people reach the console, with no trailing slash: `https://console.frapp.live`. */
  publicUrl: string;
  /** The console's own Supabase project, used only for GitHub sign-in. */
  supabaseUrl: string;
  /** The console's Google Cloud project, whose Secret Manager holds its secrets. */
  gcpProjectId: string;
  allowlist: readonly AllowedAccount[];
  /** The bucket nightly backups go to, or null where none are kept (a developer's machine). */
  backupsBucket: string | null;
  /** The commit this build was made from, or `dev`. */
  release: string;
  port: number;
}

function requireUrl(value: unknown, what: string): string {
  if (typeof value !== "string") throw new Error(`${what} is missing from the console's config.`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${what} is not a URL: ${JSON.stringify(value)}`);
  }
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error(`${what} must be https: ${JSON.stringify(value)}`);
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error(`${what} must be an origin with no path: ${JSON.stringify(value)}`);
  }
  return url.origin;
}

function parseAllowlist(value: unknown): AllowedAccount[] {
  if (!Array.isArray(value)) throw new Error("The console's allowlist is missing from its config.");
  return value.map((entry: unknown) => {
    const account = entry as Partial<AllowedAccount> | null;
    if (
      !account ||
      !Number.isSafeInteger(account.id) ||
      (account.id as number) <= 0 ||
      typeof account.login !== "string" ||
      !account.login
    ) {
      throw new Error(`An allowlist entry needs a GitHub numeric id and a login: ${JSON.stringify(entry)}`);
    }
    if (account.name !== undefined && (typeof account.name !== "string" || !/^[^\n_]{1,60}$/.test(account.name.trim()))) {
      throw new Error(`An allowlist entry's name is one line of at most 60 characters with no underscore: ${JSON.stringify(entry)}`);
    }
    return { id: account.id as number, login: account.login, ...(account.name ? { name: account.name.trim() } : {}) };
  });
}

/**
 * Checks a config object. There is no default for anything that decides who
 * gets in or which project is talked to: a missing value stops the boot.
 */
export function parseConfig(raw: unknown, env: NodeJS.ProcessEnv = {}): ConsoleConfig {
  const value = (raw ?? {}) as Record<string, unknown>;
  if (typeof value.gcpProjectId !== "string" || !value.gcpProjectId) {
    throw new Error("gcpProjectId is missing from the console's config.");
  }
  const port = Number(env.PORT ?? value.port ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`PORT is not a port: ${env.PORT}`);
  return {
    publicUrl: requireUrl(env.CONSOLE_PUBLIC_URL ?? value.publicUrl, "publicUrl"),
    supabaseUrl: requireUrl(env.CONSOLE_SUPABASE_URL ?? value.supabaseUrl, "supabaseUrl"),
    gcpProjectId: value.gcpProjectId,
    allowlist: parseAllowlist(value.allowlist),
    backupsBucket: typeof value.backupsBucket === "string" && value.backupsBucket ? value.backupsBucket : null,
    release: typeof value.release === "string" && value.release ? value.release : "dev",
    port,
  };
}

/** The config a build writes beside the server (`scripts/build.mjs`). */
export function loadConfig(path: string, env: NodeJS.ProcessEnv = process.env): ConsoleConfig {
  return parseConfig(JSON.parse(readFileSync(path, "utf8")), env);
}

/** True when this GitHub account is on the allowlist. Only the numeric id is compared. */
export function isAllowed(config: Pick<ConsoleConfig, "allowlist">, githubId: number): boolean {
  return config.allowlist.some((account) => account.id === githubId);
}
