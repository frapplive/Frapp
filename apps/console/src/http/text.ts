/** How a value is written into a page. pages.ts re-exports these; the chart kit (charts.ts) takes them from here, since pages.ts draws charts too. */

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Every value that reaches a page goes through this. */
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);

/** A number as a page writes it: 6,694. */
export const count = (value: number) => value.toLocaleString("en-US");

/** A count and its noun: "1 load", "1,204 loads". */
export const plural = (value: number, one: string, many = `${one}s`) => `${count(value)} ${value === 1 ? one : many}`;

/** 1st, 2nd, 3rd, 4th, 11th, 21st: a place in line (#7420). */
export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}
