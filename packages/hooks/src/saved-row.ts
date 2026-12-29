/**
 * A read list with a save's answer in its row, so what was saved shows even
 * when the read after it fails. A list not read yet is left alone.
 */
export function withSavedRow<List>(list: List, saved: unknown): List {
  const row = saved as { id?: unknown } | null | undefined;
  if (!Array.isArray(list) || row?.id === undefined) return list;
  return list.map((each: { id?: unknown }) =>
    each.id === row.id ? { ...each, ...row } : each,
  ) as List;
}
