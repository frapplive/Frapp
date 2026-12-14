/**
 * What a tool is made of: the shape of what it takes, how that is checked,
 * what it runs with, and `tool`, which makes one. tools.ts is the list;
 * each family of tools (tools.ts's own tracker tools, tools-calls.ts,
 * tools-agents.ts) is built with this, which is why it is a file of its
 * own: a family imports it, and the list imports the family.
 */

import type { ConsoleConfig } from "./config.js";
import type { AgentSession, Caller } from "./agent-door.js";
import type { Cards } from "./cards.js";
import type { Db } from "./db.js";
import { NotAllowed, NotValid, type Acts, type Asker } from "./github-act.js";
import type { Queue } from "./queue.js";
import type { StagingReader } from "./staging-read.js";
import { NotStarted, type Starts } from "./starts.js";
import type { TeamReads } from "./team-reads.js";
import { KEY_ADVICE, KEY_FIELD, onceForKey } from "./tool-keys.js";
import { SWITCHED_OFF, switchedOff, type ReadFamily } from "./tool-switches.js";

// ── What a tool takes ────────────────────────────────────────────────────────

type Plain =
  | { type: "string"; description: string; max?: number; enum?: readonly string[]; optional?: true }
  | { type: "integer"; description: string; min?: number; max?: number; optional?: true }
  | { type: "boolean"; description: string; optional?: true };
/** A list of objects, each of plain fields. `most` bounds how many are read. */
type Listed = { type: "list"; description: string; of: Record<string, Plain>; most: number; optional?: true };
/** A list of short texts. `most` bounds how many, `max` each one's length. */
type Strings = { type: "strings"; description: string; most: number; max: number; optional?: true };
/** One object of plain fields. */
type Grouped = { type: "object"; description: string; of: Record<string, Plain>; optional?: true };
type Field = Plain | Listed | Strings | Grouped;
type Shape = Record<string, Field>;

type ValueOf<F> = F extends { type: "list"; of: infer O extends Record<string, Plain> }
  ? Parsed<O>[]
  : F extends { type: "object"; of: infer O extends Record<string, Plain> }
  ? Parsed<O>
  : F extends { type: "strings" }
    ? string[]
    : F extends { type: "string"; enum: readonly (infer E)[] }
    ? E
    : F extends { type: "string" }
      ? string
      : F extends { type: "integer" }
        ? number
        : boolean;
type Parsed<S extends Shape> = { [K in keyof S]: S[K] extends { optional: true } ? ValueOf<S[K]> | undefined : ValueOf<S[K]> };

/** The shape as the JSON Schema a client is shown. */
function schemaOf(shape: Shape): { type: "object"; properties: Record<string, Record<string, unknown>>; required: string[]; additionalProperties: false } {
  const properties: Record<string, Record<string, unknown>> = {};
  for (const [name, field] of Object.entries(shape)) {
    if (field.type === "list") {
      properties[name] = { type: "array", description: field.description, items: schemaOf(field.of), maxItems: field.most };
      continue;
    }
    if (field.type === "object") {
      properties[name] = { ...schemaOf(field.of), description: field.description };
      continue;
    }
    if (field.type === "strings") {
      properties[name] = { type: "array", description: field.description, items: { type: "string", maxLength: field.max }, maxItems: field.most };
      continue;
    }
    properties[name] = {
      type: field.type,
      description: field.description,
      ...(field.type === "string" && field.enum ? { enum: field.enum } : {}),
      ...(field.type === "string" && field.max ? { maxLength: field.max } : {}),
      ...(field.type === "integer" && field.min !== undefined ? { minimum: field.min } : {}),
      ...(field.type === "integer" && field.max !== undefined ? { maximum: field.max } : {}),
    };
  }
  return {
    type: "object",
    properties,
    required: Object.entries(shape).flatMap(([name, field]) => (field.optional ? [] : [name])),
    additionalProperties: false,
  };
}

/** Reads what a client sent against a shape, or says what is wrong with it. Nothing the shape does not name is let through. `within` names the list entry being read. */
export function parseArguments<S extends Shape>(shape: S, sent: unknown, within = ""): Parsed<S> {
  if (sent !== undefined && (typeof sent !== "object" || sent === null || Array.isArray(sent))) throw new NotValid(within ? `"${within}" is not an object.` : "The arguments are not an object.");
  const given = (sent ?? {}) as Record<string, unknown>;
  for (const name of Object.keys(given)) if (!Object.hasOwn(shape, name)) throw new NotValid(within ? `"${within}" has nothing named "${name.slice(0, 40)}".` : `There is no argument named "${name.slice(0, 40)}".`);
  const parsed: Record<string, unknown> = {};
  for (const [bare, field] of Object.entries(shape)) {
    const value = given[bare];
    // Inside a list, a field is named with where it is: "options 2 label".
    const name = within ? `${within} ${bare}` : bare;
    if (value === undefined || value === null) {
      if (!field.optional) throw new NotValid(`"${name}" is missing.`);
      continue;
    }
    if (field.type === "list") {
      if (!Array.isArray(value)) throw new NotValid(`"${name}" is not a list.`);
      if (value.length > field.most) throw new NotValid(`"${name}" is too long: the most is ${field.most}.`);
      parsed[bare] = value.map((one, index) => parseArguments(field.of, one, `${name} ${index + 1}`));
      continue;
    }
    if (field.type === "object") {
      parsed[bare] = parseArguments(field.of, value, name);
      continue;
    }
    if (field.type === "strings") {
      if (!Array.isArray(value)) throw new NotValid(`"${name}" is not a list.`);
      if (value.length > field.most) throw new NotValid(`"${name}" is too long: the most is ${field.most}.`);
      for (const [index, one] of value.entries()) {
        if (typeof one !== "string") throw new NotValid(`"${name} ${index + 1}" is not text.`);
        if (one.length > field.max) throw new NotValid(`"${name} ${index + 1}" is too long: the most is ${field.max} characters.`);
      }
      parsed[bare] = value;
      continue;
    }
    if (field.type === "string") {
      if (typeof value !== "string") throw new NotValid(`"${name}" is not text.`);
      if (field.enum && !field.enum.includes(value)) throw new NotValid(`"${name}" is not one of: ${field.enum.join(", ")}.`);
      if (field.max && value.length > field.max) throw new NotValid(`"${name}" is too long: the most is ${field.max.toLocaleString("en-US")} characters.`);
    } else if (field.type === "integer") {
      if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new NotValid(`"${name}" is not a whole number.`);
      if (value < (field.min ?? 1) || value > (field.max ?? 999_999_999)) throw new NotValid(`"${name}" is out of range.`);
    } else if (typeof value !== "boolean") throw new NotValid(`"${name}" is not true or false.`);
    parsed[bare] = value;
  }
  return parsed as Parsed<S>;
}

// ── What a tool is ───────────────────────────────────────────────────────────

/** A comment as a tool hands it over. */
interface ToolComment {
  author: string;
  body: string;
  at: Date;
}

/** What a call runs with: who is calling, and the console's means. */
export interface ToolContext {
  db: Db;
  caller: Caller;
  /** The caller as the tracker names them, with the connection's name as the agent. */
  asker: Asker;
  session: AgentSession | null;
  now: Date;
  publicUrl: string;
  /** Who can sign in to the console, the owner first. */
  people: ConsoleConfig["allowlist"];
  /** The same acts the console's buttons call; null while the console is not connected to GitHub. */
  acts: Acts | null;
  /** Whether a change can be made now, and if not, why. `starting`: only because the console has just started and is still connecting to GitHub. */
  writing(): Promise<{ can: boolean; why: string; starting?: boolean }>;
  /** An item's comments, read through the console's GitHub App; null when they cannot be read. */
  comments(number: number, total: number): Promise<{ comments: ToolComment[]; more: boolean } | null>;
  /** Called after a comment is added, so the next read shows it. */
  commented(number: number): void;
  /** Starting agents in the connected Claude accounts (starts.ts); null where this console does not. */
  starts: Starts | null;
  /** The start queue every start but a test goes through (queue.ts, #7018); null where this console starts no agents. */
  queue: Queue | null;
  /** Decision cards (cards.ts); null where this console starts no agents. */
  cards: Cards | null;
  /** The reader of the staging database (staging-read.ts, #7764), or null while its connection string is not stored. Left out where a console has none. */
  staging?: () => StagingReader | null;
  /** Beta Watch's reads of the app's databases (team-reads.ts, #7943); absent where this console has none. */
  team?: TeamReads;
  /** The keys the read tools read Sentry and PostHog with (tools-reads.ts), from the console's own process; absent where this console has none. */
  reads?: ProviderReads;
  /** Set on a bounded tool's call (`bounded`): aborts its provider calls when its time is up. */
  signal?: AbortSignal;
}

/**
 * What the read tools reach providers with: the console's fetch, and each key as the console's own process holds it.
 * A key is never handed to an agent: a tool uses it and answers what it read.
 */
export interface ProviderReads {
  fetch: typeof fetch;
  /** Sentry's API token: the one kept on Health, else Infisical's; null when neither is held. */
  sentryToken(): Promise<string | null>;
  /** PostHog's personal API key and its region's host, as kept on Health; null when none is. */
  posthog(): Promise<{ key: string; host: string } | null>;
}

// ── Bounds on a read (#7762) ─────────────────────────────────────────────────

/** Every bounded read: done in 5 seconds, at most 200 rows, at most 20 calls a minute from one session. */
export const BOUNDS = { ms: 5_000, rows: 200, perMinute: 20 } as const;

/**
 * A read the console would not or could not make: switched off, not connected, too many too fast, too slow, or
 * refused by its provider. Said to the agent as the tool's answer (agent-mcp.ts), with `code` as the log's reason.
 */
export class ReadRefused extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

/** Each session's bounded calls in the last minute, oldest first. In memory: a restart forgets them, which only lets a few more through. */
const recentReads = new Map<string, number[]>();

/** Counts one bounded call, or refuses it when its session made `perMinute` in the last minute. */
export function countRead(who: string, at: number, perMinute: number = BOUNDS.perMinute): void {
  const kept = (recentReads.get(who) ?? []).filter((one) => one > at - 60_000);
  if (kept.length >= perMinute) {
    recentReads.set(who, kept);
    const wait = Math.max(1, Math.ceil(((kept[0] as number) + 60_000 - at) / 1000));
    throw new ReadRefused(`Too many reads: this session made ${perMinute} in the last minute. Try again in ${wait} s.`, "rate_limited");
  }
  kept.push(at);
  recentReads.set(who, kept);
  // Sessions that went quiet are let go, so the map stays small.
  if (recentReads.size > 1_000) for (const [key, times] of recentReads) if (!times.some((one) => one > at - 60_000)) recentReads.delete(key);
}

/** Rows cut to the most a bounded read answers, and whether any were left out. A query asks for one more than the most, so `more` is known. */
export const capped = <T>(rows: readonly T[], most: number = BOUNDS.rows): { rows: T[]; more: boolean } => ({ rows: rows.slice(0, most), more: rows.length > most });

/** One query of the console's database that gives up after the bound's time, in a transaction of its own so the limit ends with it. */
export async function boundedQuery<R>(db: Db, sql: string, params: readonly unknown[] = [], ms: number = BOUNDS.ms): Promise<R[]> {
  return db.transaction(async (tx) => {
    await tx.query(`set local statement_timeout = ${Math.floor(ms)}`);
    return (await tx.query<R>(sql, params)).rows;
  });
}

/** A change cannot be made: the console may not write. The message is the reason, for the agent. */
export class ReadOnly extends Error {}

/** A change cannot be made yet: the console has just started and is still connecting to GitHub. Sending it again in a few seconds works. */
export class NotReady extends Error {}

const NOT_READY_WORDS = `The console is not ready to write yet: it has just started, or GitHub has not answered. Nothing was changed: send this again in 5 seconds (with the same key, if you gave one).`;

/** Throws the reason a change cannot be made now, when it cannot. */
export function mustWrite(write: { can: boolean; why: string; starting?: boolean }): void {
  if (write.can) return;
  if (write.starting) throw new NotReady(NOT_READY_WORDS);
  throw new ReadOnly(`${write.why || "The console is not connected to GitHub"}. Nothing was changed.`);
}

/** For a write that needs the console connected to GitHub but not GitHub's permission to write (starting an agent): refuses it only while the console is starting. */
export function notWhileStarting(write: { starting?: boolean }): void {
  if (write.starting) throw new NotReady(NOT_READY_WORDS);
}

/**
 * The refusals a keyed tool raises before its first write: checks of what
 * was sent, of who may, of whether the console can write now, and a start
 * refused before Anthropic was asked. Anything else (GitHub refusing or
 * timing out, the database failing) can come after a write has been made,
 * so it leaves the key's outcome unknown (tool-keys.ts).
 */
const refusedBeforeWriting = (error: unknown) =>
  error instanceof NotValid || error instanceof NotAllowed || error instanceof ReadOnly || error instanceof NotReady || (error instanceof NotStarted && !error.failed);

interface ToolAnswer {
  result: unknown;
  /** The issue or pull request the call was about, for the log. */
  target?: number | null;
}

export interface Tool {
  name: string;
  title: string;
  description: string;
  /** False for a tool that only reads. */
  writes: boolean;
  /** True for a tool whose texts are what people wrote (the Hub's): the call log keeps none of them. */
  private?: boolean;
  /** The read family it belongs to (tool-switches.ts): left out of the tool list of a person it is switched off for. */
  family?: ReadFamily;
  inputSchema: ReturnType<typeof schemaOf>;
  /** The number a call is about, read from its arguments without running it. */
  targetOf(sent: unknown): number | null;
  run(context: ToolContext, sent: unknown): Promise<ToolAnswer>;
}

export type ToolMaker = typeof tool;

export function tool<const S extends Shape>(definition: {
  name: string;
  title: string;
  description: string;
  writes: boolean;
  /** The call log keeps none of the texts this tool is sent or answers. */
  private?: true;
  input: S;
  /** The argument that names the issue the call is about. */
  about?: keyof S & string;
  /** True for a write an agent may send again with the same `key` (tool-keys.ts): the change is made once. */
  keyed?: true;
  /** The read family the owner can switch off for a person (tool-switches.ts). */
  family?: ReadFamily;
  /** True for a read held to `BOUNDS`: its time, and how many calls a session may make a minute. Its rows are cut by the tool (`capped`). */
  bounded?: true;
  run(context: ToolContext, args: Parsed<S>): Promise<unknown>;
}): Tool {
  const { input: own, about, run: runOwn, keyed, bounded, description, ...rest } = definition;
  const run = async (context: ToolContext, args: Parsed<S>): Promise<unknown> => {
    if (definition.family && (await switchedOff(context.db, context.caller.githubId)).has(definition.family)) throw new ReadRefused(SWITCHED_OFF(definition.family), "switched_off");
    if (!bounded) return runOwn(context, args);
    countRead(context.session?.id ?? `connection ${context.caller.connectionId}`, context.now.getTime());
    const signal = AbortSignal.timeout(BOUNDS.ms);
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ReadRefused(`The read took longer than ${BOUNDS.ms / 1000} seconds, so the console stopped it. Narrow it (fewer days, one project) and try again.`, "too_slow")), BOUNDS.ms + 250);
    });
    try {
      return await Promise.race([runOwn({ ...context, signal }, args), late]);
    } catch (error) {
      // A provider call cut by the signal says so in the same words.
      // A database read past `statement_timeout` (57014, query_canceled) is the same.
      if (!(error instanceof ReadRefused) && (signal.aborted || (error as { code?: unknown } | null)?.code === "57014")) throw new ReadRefused(`The read took longer than ${BOUNDS.ms / 1000} seconds, so the console stopped it. Narrow it (fewer days, one project) and try again.`, "too_slow");
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };
  const input = (keyed ? { ...own, key: KEY_FIELD } : own) as S;
  const targetOf = (sent: unknown): number | null => {
    const value = about && typeof sent === "object" && sent !== null ? (sent as Record<string, unknown>)[about] : null;
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value < 1_000_000_000 ? value : null;
  };
  const answer = async (context: ToolContext, sent: unknown, args: Parsed<S>): Promise<ToolAnswer> => {
    const result = await run(context, args);
    // A tool that makes an issue says its number in what it answers.
    const made = typeof result === "object" && result !== null ? (result as { number?: unknown }).number : null;
    return { result, target: targetOf(sent) ?? (typeof made === "number" ? made : null) };
  };
  return {
    ...rest,
    description: keyed ? description + KEY_ADVICE : description,
    inputSchema: schemaOf(input),
    targetOf,
    async run(context, sent) {
      const parsed = parseArguments(input, sent);
      const { key, ...args } = parsed as Parsed<S> & { key?: string };
      if (!keyed || key === undefined) return answer(context, sent, parsed);
      return onceForKey(context.db, { connectionId: context.caller.connectionId, tool: definition.name, key, args, now: context.now, beforeAnyWrite: refusedBeforeWriting }, () => answer(context, sent, args as Parsed<S>));
    },
  };
}
