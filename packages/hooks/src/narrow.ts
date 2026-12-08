/**
 * Field readers for an API body read as `unknown`: a row that can't be drawn
 * honestly (no id, no timestamp) is dropped where it is read rather than
 * rendered as "Invalid Date" downstream. The phone's More-hub selectors
 * (`apps/mobile/lib/more/narrow.ts`) and the task rows (`./task-page`) read
 * through these, one copy.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Every record in `data`, or `[]` when it is not a list. */
export function records(data: unknown): Record<string, unknown>[] {
  return Array.isArray(data) ? data.filter(isRecord) : [];
}

/** A non-empty string, or `null`. Empty is treated as absent throughout. */
export function str(row: Record<string, unknown>, key: string): string | null {
  const raw = row[key];
  return typeof raw === "string" && raw.trim().length > 0 ? raw : null;
}

/** A finite number, or `null`. Rejects `NaN`, which arithmetic would spread. */
export function num(row: Record<string, unknown>, key: string): number | null {
  const raw = row[key];
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}
