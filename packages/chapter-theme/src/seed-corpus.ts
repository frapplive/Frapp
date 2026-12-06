import { HOUSE_SEED } from "./accent-vars.js";

/**
 * Every distinct color `supabase/seed/chapter_directory.csv` has carried — 50
 * real fraternity chapters, 18 distinct after dedupe.
 *
 * Frozen here rather than read from the CSV at test time. The seed file is real
 * production data that gets edited (it was repaired wholesale in #903), and a
 * suite that reads it would change what it asserts whenever that data moves —
 * failing on a data edit, or worse, silently narrowing its own coverage. The
 * point of these values is that they are *awkward* — near-black `#1F1A15`, pure
 * `#FFFFFF` and `#000000`, silver `#C0C0C0`, hot pink `#FF69B4`, and the light
 * gold `#C9A56F` that 45 of the 50 chapters use as their accent.
 *
 * **That freeze has now paid for itself, which is why the count no longer
 * matches the file.** `default_colors` was a `{ dark, accent }` pair when this
 * list was taken: 18 distinct across both halves, of which only 5 were accents.
 * #1225 dropped the dead `dark` half, so the CSV then held 50 values and 5
 * distinct colors — `#BF0A30`, `#C0C0C0`, `#C9A56F`, `#FF69B4`, `#FFFFFF`.
 * Reading it at test time would therefore have silently cut this corpus from 18
 * seeds to those 5, which is the exact narrowing this docstring predicted. Since
 * the Wikipedia-built seed (#232, 2026-11-06) every row carries `#C9A56F`, so it
 * would now cut it to one.
 *
 * Note *which* 13 it would drop, because it is the opposite of what a skim
 * suggests: every dark one. Pure black `#000000`, near-black `#1F1A15`, and the
 * navies, greens and maroons. What survives is the light end alone — white,
 * silver, hot pink and the gold — which is the worst possible corpus for a
 * dark-appearance generator, since the black/white `on-primary` substitution
 * (`engine.spec.ts`) is exercised precisely by seeds near the luminance crossover. The list
 * stays as it is: these are the stress seeds, and where they came from does not
 * change what the engine owes them.
 *
 * Here, not in a spec, so every suite that measures a chapter's colour reads
 * one list: the engine's own, the legacy look's contrast guards
 * (`apps/web/tests/signet-contrast.ts`) and the new look's
 * (`apps/mobile/frapp/chat/chat-background-contrast.spec.ts`). Nothing that
 * ships reads it.
 */
const REAL_CHAPTER_COLORS = [
  "#000000",
  "#003087",
  "#006400",
  "#1F1A15",
  "#1F4E79",
  "#472B62",
  "#4B0082",
  "#4B1A7E",
  "#4B2E2E",
  "#800000",
  "#8B0000",
  "#8B4513",
  "#BF0A30",
  "#C0C0C0",
  "#C9A56F",
  "#CC0000",
  "#FF69B4",
  "#FFFFFF",
] as const;

/** The real chapter colours, plus the house default every new chapter starts on. */
export const CHAPTER_SEED_CORPUS: readonly string[] = [
  ...REAL_CHAPTER_COLORS,
  HOUSE_SEED,
];
