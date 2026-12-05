/**
 * The order a menu's rows are drawn in, on web and on the phone (UI cutover
 * Stage 1, the #6446 contract; #6681). One list given to either app's menu
 * comes out in one order: destructive rows last, under a line, whatever
 * order they came in, and no line that divides nothing (first, last, or two
 * in a row). Otherwise the order given is kept.
 *
 * Generic over the row, so web's rows (a React symbol) and the phone's (a
 * symbol name) both go through it.
 */
export function menuOrder<Row extends { danger?: boolean }>(
  entries: readonly (Row | "separator")[],
): (Row | "separator")[] {
  const safe = entries.filter(
    (entry) => entry === "separator" || !entry.danger,
  );
  const danger = entries.filter(
    (entry): entry is Row => entry !== "separator" && !!entry.danger,
  );
  const ordered: (Row | "separator")[] = [];
  for (const entry of danger.length > 0
    ? [...safe, "separator" as const, ...danger]
    : safe) {
    const last = ordered[ordered.length - 1];
    if (entry === "separator" && (last === undefined || last === "separator")) {
      continue;
    }
    ordered.push(entry);
  }
  if (ordered[ordered.length - 1] === "separator") ordered.pop();
  return ordered;
}
