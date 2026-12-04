/**
 * A list the API answered, or none: anything that isn't an array (an error
 * body, `undefined` while loading) reads as empty. Its own module so the new
 * tree's plumbing can use it without `lib/utils`'s class helpers.
 */
export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}
