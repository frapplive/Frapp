/**
 * How the manager asks a model anything (#6877): through `callManager`,
 * which refuses when the manager is off (no key stored) or when the call
 * could pass the month's cap, and otherwise reserves, calls and settles
 * (spend.ts). There is no real Anthropic client yet; it arrives with the
 * first suggestion (step 2). Tests stand in a fake.
 *
 * Nothing here writes a prompt, an answer or the key anywhere: the spend
 * table holds counts and money, and nothing is logged.
 */

import type { Db } from "../db.js";
import { fail, reserve, settle } from "./spend.js";

export interface ManagerAsk {
  model: string;
  system: string;
  prompt: string;
  maxOutputTokens: number;
}

export interface ManagerAnswer {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

/** A model the manager can ask. `key` is the stored Anthropic key; an implementation sends it and keeps it nowhere. */
export interface ManagerModel {
  complete(ask: ManagerAsk, key: string): Promise<ManagerAnswer>;
}

/** Thrown by a model for a request that provably never left this machine, so its reservation is given back. */
export class NeverSent extends Error {}

export class ManagerOff extends Error {
  readonly reason = "off";
}

/**
 * Room left for what the API adds to a prompt (message framing, and its
 * own system prompt when tools are sent), on top of the prompt's bytes.
 */
const FRAMING_TOKENS = 1_000;

/**
 * The most input tokens a prompt can be billed as: a token is never shorter
 * than one byte, so the UTF-8 length is an upper bound. Generous on
 * purpose: the reservation is a ceiling, and settling records the real count.
 */
export function inputCeiling(ask: Pick<ManagerAsk, "system" | "prompt">): number {
  return Buffer.byteLength(ask.system, "utf8") + Buffer.byteLength(ask.prompt, "utf8") + FRAMING_TOKENS;
}

/**
 * Asks the model once, inside the cap. Throws ManagerOff with no key,
 * OverCap (spend.ts) at the cap, and whatever the model threw after
 * failing its reservation. `reason` is a short code, never text.
 */
export async function callManager({
  db,
  key,
  model,
  ask,
  reason,
  now = () => new Date(),
}: {
  db: Db;
  key: string | null;
  model: ManagerModel;
  ask: ManagerAsk;
  reason: string;
  now?: () => Date;
}): Promise<ManagerAnswer> {
  if (!key) throw new ManagerOff("The manager is off: no Anthropic key is stored for it.");
  const reservation = await reserve(db, { model: ask.model, maxInputTokens: inputCeiling(ask), maxOutputTokens: ask.maxOutputTokens, reason }, now());
  let answer: ManagerAnswer;
  try {
    answer = await model.complete(ask, key);
  } catch (error) {
    // The model's error is the one that matters. If the row cannot be
    // updated it stays reserved at its worst case, which counts more, never less.
    await fail(db, reservation, { sent: !(error instanceof NeverSent) }, now()).catch(() => {});
    throw error;
  }
  // An answer already paid for is not thrown away because its row could not
  // be settled; the row then keeps its worst case for the month, as above.
  await settle(db, reservation, answer, now()).catch(() => {});
  return answer;
}
