import { isMoveScreenName } from "./move-timer";
import {
  CHECKS,
  cleanFacts,
  CLIENT_ROW_KINDS,
  type ClientRow,
  fits,
  isWord,
  OUTCOMES,
} from "./row";
import { UI_EVENTS } from "./ui-events";

const SHAPES = {
  visit: /^v[0-9a-f]{16}$/,
  /** The phone's `1.2.0`, or the seven characters of the web's commit. */
  version: /^(?:\d{1,4}\.\d{1,4}\.\d{1,4}|[0-9a-f]{7})$/,
  update_id: /^[0-9a-f]{8}$/,
  /** An error code of the API's, a status, an error's name, or a check's word. */
  code: /^[\w.-]{1,60}$/,
} as const;
const REQUEST_ID = /^req_[0-9a-f-]{36}$/;
/** As the contract writes a path, so a quiet one can't be spelled past its list. */
const CALL =
  /^(?:GET|HEAD|OPTIONS|POST|PUT|PATCH|DELETE) (?=.{1,150}$)(?:\/(?:[a-z][a-z0-9.-]*|\{\w+\}))+$/;
/** What an app puts up, and names: an interface event, or one of its own two. */
const isShown = (name: unknown): boolean =>
  typeof name === "string" &&
  (Object.hasOwn(UI_EVENTS, name) ||
    name === "error-card" ||
    name === "upload");
const LONGEST_MS = 7 * 24 * 60 * 60 * 1000;
const MOST = 1_000_000;

/** An app's visit or update, or nothing when it hasn't the shape we give one. */
export const visitOf = (value: unknown): string | undefined =>
  fits(SHAPES.visit, value) ? value : undefined;
export const updateOf = (value: unknown): string | undefined =>
  fits(SHAPES.update_id, value) ? value : undefined;

const count = (value: unknown, most: number): number | undefined =>
  typeof value === "number" && value >= 0 && value <= most
    ? Math.round(value)
    : undefined;

/**
 * A client's row, rebuilt from only what a client may say, or null for one that
 * can't be kept. Who sent it, from which app, and when it arrived are never
 * read from it: the API knows them from the session and the headers.
 */
export function clientRow(raw: unknown): ClientRow | null {
  if (typeof raw !== "object" || raw === null) return null;
  const given = raw as { readonly [K in keyof ClientRow]?: unknown };
  const { id, name } = given;
  const kind = CLIENT_ROW_KINDS.find((each) => each === given.kind);
  const at = typeof given.at === "string" ? Date.parse(given.at) : NaN;
  const named =
    kind === "act"
      ? fits(CALL, name)
      : kind === "screen"
        ? isScreen(name)
        : kind === "shown"
          ? isShown(name)
          : kind === "check"
            ? CHECKS.some((each) => each === name)
            : isWord(name);
  if (!kind || !named || Number.isNaN(at)) return null;
  if (typeof id !== "string" || id.length < 16 || id.length > 64) return null;
  return {
    id,
    at: new Date(at).toISOString(),
    kind,
    name: name as string,
    outcome: OUTCOMES.find((each) => each === given.outcome),
    code: fits(SHAPES.code, given.code) ? given.code : undefined,
    ms: count(given.ms, LONGEST_MS),
    visit: visitOf(given.visit),
    seq: count(given.seq, MOST),
    target: count(given.target, MOST),
    screen: isScreen(given.screen) ? given.screen : undefined,
    version: fits(SHAPES.version, given.version) ? given.version : undefined,
    update_id: updateOf(given.update_id),
    request_id:
      typeof given.request_id === "string" && REQUEST_ID.test(given.request_id)
        ? given.request_id
        : undefined,
    chapter: typeof given.chapter === "string" ? given.chapter : undefined,
    facts:
      typeof given.facts === "object" && given.facts !== null
        ? cleanFacts(given.facts as Record<string, unknown>)
        : undefined,
    quiet: given.quiet === true ? true : undefined,
  };
}

const isScreen = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 120 && isMoveScreenName(value);
