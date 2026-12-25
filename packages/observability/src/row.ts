/** The kinds the web and the phone write; the API writes the rest. */
export const CLIENT_ROW_KINDS = [
  "act",
  "screen",
  "shown",
  "fact",
  "check",
] as const;
export type ClientRowKind = (typeof CLIENT_ROW_KINDS)[number];

/** What an open chat checks of itself (`chat-checks.ts` in `@repo/hooks`). */
export const CHECKS = [
  "mine-on-screen",
  "messages-in-order",
  "real-names",
] as const;
export type CheckName = (typeof CHECKS)[number];

export const OUTCOMES = [
  "ok",
  "refused",
  "failed",
  /** The app gave up on an answer. */
  "timed_out",
  /** Whoever asked went away first, or cancelled it. */
  "abandoned",
  /** Still going; a later row with the same request id says how it ended. */
  "waiting",
] as const;
export type Outcome = (typeof OUTCOMES)[number];

/**
 * One thing that happened, in the one shape its writers and its readers share.
 * Never typed text, a name, an email, an address or a record's id, save a
 * chapter's public name on its own `state` row
 * (`spec/behavior/observability.md` § Records).
 */
export interface Row {
  id: string;
  /** When it ended; only the day, for a feature whose rows name nobody. */
  at: string;
  /**
   * `act` is one call an app made to the API, `screen` one screen opened,
   * `shown` something the app put up (a sheet, a toast, an error card), and
   * `check` something a screen found wrong with itself. Every night, `state` is
   * how a chapter stands and `forget` is a deleted account.
   */
  kind: "request" | "job" | ClientRowKind | "state" | "forget";
  /**
   * `POST /v1/tasks/{id}`, the job's own name, the screen, the thing shown, the
   * fact's, or the check's.
   */
  name: string;
  outcome?: Outcome;
  /** The refusal's code, where something went wrong although it answered, or what a check found. */
  code?: string;
  ms?: number;
  person?: string;
  /** Whether that person is one of the Frapp team. Only beside `person`. */
  team?: boolean;
  chapter?: string;
  /** One launch of the phone app, or one load of the web app, for one account. */
  visit?: string;
  /** An app row's place in its visit. */
  seq?: number;
  /** Whether a write was to the first, the second… different thing this visit wrote to. */
  target?: number;
  /** The screen it happened on; a `screen` row's is the one it was opened from. */
  screen?: string;
  app?: string;
  platform?: string;
  version?: string;
  /** The over-the-air update the phone runs, on top of `version`. */
  update_id?: string;
  api_commit?: string;
  request_id?: string;
  sentry_id?: string;
  /** One JSON object. A request's or a job's holds its facts by name. */
  facts?: string;
}

export type Facts = Record<string, string | number | boolean>;

/** A row as an app sends it to `POST /v1/rows`. */
export type ClientRow = Pick<
  Row,
  | "id"
  | "at"
  | "name"
  | "outcome"
  | "code"
  | "ms"
  | "visit"
  | "seq"
  | "target"
  | "screen"
  | "version"
  | "update_id"
  | "request_id"
> & {
  kind: ClientRowKind;
  /** The chapter's id. The API writes only its code. */
  chapter?: string;
  facts?: Facts;
  /**
   * The app saw that it is a quiet feature's (`quiet-features.ts`), sometimes
   * only by the body of the call. It can only take away what a row says.
   */
  quiet?: true;
};

/** The most rows one post carries. */
export const ROWS_PER_POST = 50;

/**
 * Calls that leave no row, on the API's side or an app's: probes, the rows
 * themselves, the events that become rows of their own, and the waitlist,
 * which the privacy page keeps out of our analytics.
 */
export const UNRECORDED_ROUTES: ReadonlySet<string> = new Set([
  "/health",
  "/health/ready",
  "/v1/rows",
  "/v1/analytics/events",
  "/v1/waitlist",
  "/v1/waitlist/details",
]);

/** Every write leaves a row; a read that went well, only when it took longer than this. */
export const SLOW_READ_MS = 1_000;

/**
 * A short closed word, or a prompt with its version (`minutes.draft@v3`):
 * nothing a sentence, an email, a phone number or an address fits.
 */
const WORD = /^[a-z][\w.:-]{0,39}(?:@v\d{1,4})?$/i;
/** A refusal's code, a catch's site or a place in our source (`thrownAt`). */
const CODE = /^[\w$.:-]{1,120}$/;
const UUID_WITHIN = /[0-9a-f]{8}-?(?:[0-9a-f]{4}-?){3}[0-9a-f]{12}/i;

/** Whether `value` has `shape` and holds no record's id. */
export const fits = (shape: RegExp, value: unknown): value is string =>
  typeof value === "string" && shape.test(value) && !UUID_WITHIN.test(value);
export const isWord = (value: unknown): value is string => fits(WORD, value);
export const isCode = (value: unknown): value is string => fits(CODE, value);

/** Past this many facts, a client is filling a row on purpose. */
const MAX_FACTS = 40;

/** What may be kept of `facts`: numbers, yes or no, and short closed words. */
export function cleanFacts(facts: Readonly<Record<string, unknown>>): Facts {
  const kept = Object.entries(facts).filter(
    (entry): entry is [string, Facts[string]] =>
      isWord(entry[0]) &&
      (Number.isFinite(entry[1]) ||
        typeof entry[1] === "boolean" ||
        isWord(entry[1])),
  );
  return Object.fromEntries(kept.slice(0, MAX_FACTS));
}

/**
 * Wording written in code ("Report message", "event-excuses: title") as the one
 * word a row can hold. Of a line that goes on to say why, only what happened
 * is kept: the reason can be the API's own words.
 */
export function asWord(text: string): string {
  return text
    .replace(/([.!?…])\s.*$/s, "$1")
    .replace(/['’]/g, "")
    .replace(/:\s+/g, ":")
    .replace(/[^\w.:-]+/g, "-")
    .replace(/^[^a-z]+|[-.:]+$/gi, "")
    .slice(0, 40);
}

type Trusted = string & { readonly trusted: true };

/**
 * For a word our own code picks although its type is only `string`: `record()`
 * takes it on trust, and only the row's own check is left to drop it.
 */
export const trustedWord = (value: string | undefined) =>
  value as Trusted | undefined;

/**
 * Refuses a plain `string`, and one built from another (`x-${string}`), which
 * could hold anything a member typed. `{}` fits only a record whose keys are
 * open, which is what tells such a type from a list of words.
 */
type ClosedWord<V> = V extends Trusted
  ? V
  : V extends string
    ? Record<never, never> extends Record<V, 1>
      ? never
      : V
    : V;
type Closed<F> = { [K in keyof F]: ClosedWord<F[K]> };

/** `record()`, the same in the API and in the apps: something only this feature knows. */
export type RecordFact = <
  const N extends string,
  const F extends Readonly<
    Record<string, string | number | boolean | undefined>
  >,
>(
  name: N & ClosedWord<N>,
  facts: F & Closed<F>,
) => void;
