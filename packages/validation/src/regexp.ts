/**
 * `value` as a regular expression that matches it literally: every character
 * a pattern gives a meaning to is escaped, `/` included. The one copy the
 * apps and the API build a pattern from typed or stored words with.
 */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}
