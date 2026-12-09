/**
 * Guard-parse a raw text-input string into a nonnegative-by-default integer:
 * trim, then only commit a safe integer >= `min` (default 0). Anything else
 * (empty, negative, decimal, NaN, Infinity, or an integer too large to hold
 * exactly) returns `undefined` so the caller can leave the previous value in
 * place. The empty check is explicit because `Number("")` is `0`, not `NaN`.
 *
 * Its own module, which imports nothing, so bulk upload's logic
 * (`backwork-bulk/finish.ts`) reads it in both trees without `utils.ts`
 * (#7305). `utils.ts` re-exports it for everything else.
 *
 * This is the guard for `apps/web`'s integer inputs (`spec/engineering.md`
 * § Input handling): `min` on an `<input>` never stops `onChange` from handing
 * over `-3` or `1.5`. A `type="number"` input reports text it can't parse
 * (`abc`, `1e999`, a lone `-`) as `""`, so those reach a caller as a cleared
 * field. A field that takes a decimal, a sign, or a range with its own inline
 * error checks at submit instead: the invoice amount, the points adjustment
 * and the founded year do. Don't loosen this one to fit them.
 */
export function parseGuardedInt(raw: string, min = 0): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < min) return undefined;
  return parsed;
}
