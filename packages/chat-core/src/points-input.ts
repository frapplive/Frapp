import { POINTS_ADJUSTMENT_MAX } from "@repo/validation";

/**
 * A points field as typed, for the new app's New event and New task forms
 * (#7008): blank is none, otherwise a whole number up to the ledger's
 * ceiling (`POINTS_ADJUSTMENT_MAX`, which the API holds both to). `null`
 * when it isn't one, and the form says {@link POINTS_INPUT_PROBLEM}.
 */
export function pointsFromInput(input: string): number | null {
  const text = input.trim();
  if (!text) return 0;
  if (!/^\d+$/.test(text)) return null;
  const points = Number(text);
  return points <= POINTS_ADJUSTMENT_MAX ? points : null;
}

/** What a points field says when {@link pointsFromInput} refuses it. */
export const POINTS_INPUT_PROBLEM = `Points must be a whole number, up to ${POINTS_ADJUSTMENT_MAX.toLocaleString("en-US")}`;
