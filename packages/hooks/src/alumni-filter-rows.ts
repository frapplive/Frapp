import { normalizeWords } from "./fuzzy-match";
import {
  anyFilterRow,
  type FilterRow,
  type FilterRowOption,
} from "./filter-rows";

/**
 * The Directory's Alumni filters, built once for both apps (#6265): web's
 * `FilterMenu` and the phone's `FilterSheet` list the same rows, in the same
 * order, with the same words. Graduation year, City, then Company, each
 * picked from what the chapter's alumni have, as LinkedIn's Alumni tool
 * offers "Where they live" and "Where they work" from its own data.
 *
 * Until #6265 these were three typed fields sent to `GET /v1/alumni` as
 * free text. A pick from options can't miss on a typo or a spelling, needs
 * no keyboard on the phone, and filters a list the device already holds, so
 * the list narrows the moment a value is picked. The read is unpaginated, so
 * every value is in it.
 *
 * A filter with nothing to offer is left out, as the Directory's Actives rows
 * do: City while no alumnus has given one, and so on.
 */

/** The Alumni view's picks, each an option's value or `null` for any. */
export type AlumniFilter = {
  year: string | null;
  city: string | null;
  company: string | null;
};

export const NO_ALUMNI_FILTER: AlumniFilter = {
  year: null,
  city: null,
  company: null,
};

/** The fields of an alumnus the filters read (`GET /v1/alumni`'s rows). */
type AlumnusFacts = {
  graduation_year?: unknown;
  current_city?: unknown;
  current_company?: unknown;
};

export type AlumniFilterOptions = {
  year: FilterRowOption[];
  city: FilterRowOption[];
  company: FilterRowOption[];
};

/**
 * What two spellings of one place share: "Austin", "austin " and "AUSTIN"
 * are one option. Case, accents, spacing and punctuation are ignored
 * (`normalizeWords`, the filter search's own rule), so "St. Louis" and
 * "St Louis" are one option too.
 */
function factKey(text: string): string {
  return normalizeWords(text).join(" ");
}

function textOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && factKey(trimmed) ? trimmed : null;
}

function yearOf(value: unknown): string | null {
  return typeof value === "number" && Number.isInteger(value)
    ? String(value)
    : null;
}

/**
 * One option per place, labelled with the spelling most alumni used (the
 * first one seen on a tie), sorted by that label.
 */
function textOptions(values: readonly string[]): FilterRowOption[] {
  const spellings = new Map<string, Map<string, number>>();
  for (const value of values) {
    const key = factKey(value);
    const counts = spellings.get(key) ?? new Map<string, number>();
    counts.set(value, (counts.get(value) ?? 0) + 1);
    spellings.set(key, counts);
  }
  const options: FilterRowOption[] = [];
  for (const [key, counts] of spellings) {
    let label = "";
    let most = 0;
    for (const [spelling, count] of counts) {
      if (count > most) {
        label = spelling;
        most = count;
      }
    }
    options.push({ value: key, label });
  }
  return options.sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
  );
}

/** Each filter's options, from the whole alumni list. Years newest first. */
export function alumniFilterOptions(
  alumni: readonly AlumnusFacts[],
): AlumniFilterOptions {
  const years = new Set<string>();
  const cities: string[] = [];
  const companies: string[] = [];
  for (const alum of alumni) {
    const year = yearOf(alum.graduation_year);
    if (year) years.add(year);
    const city = textOf(alum.current_city);
    if (city) cities.push(city);
    const company = textOf(alum.current_company);
    if (company) companies.push(company);
  }
  return {
    year: [...years]
      .sort((a, b) => Number(b) - Number(a))
      .map((year) => ({ value: year, label: year })),
    city: textOptions(cities),
    company: textOptions(companies),
  };
}

/**
 * The picks with any that no longer has an option dropped (the last alumnus
 * in a city moved), so a stale pick reads as unpicked instead of emptying the
 * list for a reason nobody can see, as the Actives filters do.
 */
export function effectiveAlumniFilter(
  filter: AlumniFilter,
  options: AlumniFilterOptions,
): AlumniFilter {
  const known = (key: keyof AlumniFilter) =>
    filter[key] !== null && options[key].some((o) => o.value === filter[key])
      ? filter[key]
      : null;
  return {
    year: known("year"),
    city: known("city"),
    company: known("company"),
  };
}

/** The alumni every pick matches. Pass the effective filter. */
export function filterAlumni<T extends AlumnusFacts>(
  alumni: readonly T[],
  filter: AlumniFilter,
): T[] {
  const cityKey = (alum: T) => {
    const city = textOf(alum.current_city);
    return city ? factKey(city) : null;
  };
  const companyKey = (alum: T) => {
    const company = textOf(alum.current_company);
    return company ? factKey(company) : null;
  };
  return alumni.filter(
    (alum) =>
      (filter.year === null || yearOf(alum.graduation_year) === filter.year) &&
      (filter.city === null || cityKey(alum) === filter.city) &&
      (filter.company === null || companyKey(alum) === filter.company),
  );
}

/** How many picks are on. */
export function alumniFiltersOn(filter: AlumniFilter): number {
  return Object.values(filter).filter((value) => value !== null).length;
}

/**
 * The rows, in both apps' order: Graduation year, City, Company. `onChange`
 * receives only the pick that changed, so a caller applies it to its state as
 * that state reads then (a functional update): Clear all writes once per row,
 * and each write has to land on the last. Apply it over the effective filter,
 * so a stale pick goes with the next change instead of coming back when its
 * option does.
 */
export function alumniFilterRows({
  options,
  filter,
  onChange,
}: {
  options: AlumniFilterOptions;
  /** The effective filter (`effectiveAlumniFilter`). */
  filter: AlumniFilter;
  onChange: (patch: Partial<AlumniFilter>) => void;
}): FilterRow[] {
  const row = (key: keyof AlumniFilter, label: string, anyLabel: string) =>
    options[key].length > 0
      ? [
          anyFilterRow({
            key,
            label,
            anyLabel,
            options: options[key],
            value: filter[key],
            onChange: (value) => onChange({ [key]: value }),
          }),
        ]
      : [];
  return [
    ...row("year", "Graduation year", "Any year"),
    ...row("city", "City", "Any city"),
    ...row("company", "Company", "Any company"),
  ];
}
