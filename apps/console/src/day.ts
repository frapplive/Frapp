/** The owner's time zone. Every date a page writes, and the day on an "Asked by" line, is a day there. */
export const ZONE = "America/New_York";

/** The day as the tracker writes it, 2026-12-04, in the owner's time zone. */
export const dayIn = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
