import { normalizeWords } from "./fuzzy-match";
import type { FilterRowOption } from "./filter-rows";

/**
 * Filter options made from what members typed about themselves (a city, a
 * company, a major), as LinkedIn's Alumni tool offers "Where they live" from
 * its own data: only what somebody has is offered, and `factKey` folds the
 * spellings that differ in case or punctuation alone. "New York" and
 * "New York, NY" stay two options.
 */

/**
 * What two spellings of one place share: "Austin", "austin " and "AUSTIN"
 * are one option. Case, accents, spacing and punctuation are ignored
 * (`normalizeWords`, the filter search's own rule), so "St. Louis" and
 * "St Louis" are one option too. `null` for a value with no words in it.
 */
export function factKey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return normalizeWords(value).join(" ") || null;
}

/**
 * One option per fact, labelled with the spelling most members used (the
 * first one seen on a tie), sorted by that label.
 */
export function factOptions(values: readonly unknown[]): FilterRowOption[] {
  const spellings = new Map<string, Map<string, number>>();
  for (const value of values) {
    const key = factKey(value);
    if (key === null) continue;
    const spelling = (value as string).trim();
    const counts = spellings.get(key) ?? new Map<string, number>();
    counts.set(spelling, (counts.get(spelling) ?? 0) + 1);
    spellings.set(key, counts);
  }
  return [...spellings]
    .map(([value, counts]) => {
      let label = "";
      let most = 0;
      for (const [spelling, count] of counts) {
        if (count > most) {
          label = spelling;
          most = count;
        }
      }
      return { value, label };
    })
    .sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
    );
}
