/**
 * When chapters are at school. The breaks are what lies between, and nothing is called stuck in one. Schools differ by a
 * week or so: these are the weeks when most are in class. Add a line when a new term's dates are known, or the page goes
 * on saying that school is out.
 */
const TERMS = [
  { from: "2026-08-24", to: "2026-11-20" },
  { from: "2026-11-30", to: "2026-12-18" },
  { from: "2027-01-11", to: "2027-05-07" },
] as const;

/** The term that holds a day (2026-12-04), or undefined in a break. */
export const termOf = (day: string) => TERMS.find((term) => term.from <= day && day <= term.to);

/** The first day of the next term, or undefined when none is typed yet. */
export const schoolBack = (day: string) => TERMS.find((term) => term.from > day)?.from;
