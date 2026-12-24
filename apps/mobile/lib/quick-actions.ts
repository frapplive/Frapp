import AsyncStorage from "@react-native-async-storage/async-storage";
import type { NewActionKey } from "@repo/validation";

/**
 * What the sheet behind the tab bar's + shows (`frapp/shell/plus-sheet.tsx`;
 * `spec/ui/mobile/navigation.md` § Quick actions): the starting set, or the
 * arrangement a member saved on an older build, which nothing edits now.
 *
 * The actions, their order, their words and who may use each are the app's
 * New list (`@repo/validation` `sections.ts`, #5943), which web's New reads
 * too (#5946).
 */
export type QuickActionKey = NewActionKey;

/**
 * The panel holds at most nine, three rows of three (Paul, 2026-11-13: "cap it
 * at 9, and then you could go 3 rows of 3"), and stays nine with New minutes
 * and Search added (Paul, 2026-11-17, #5287): an officer who can use all ten
 * places nine and leaves one in the Add row. Recording starts from New
 * minutes' sheet, not a slot of its own (Paul, 2026-11-17: "Why have 2
 * options?").
 */
export const QUICK_ACTION_LIMIT = 9;

/**
 * How many a member starts on before they edit: two rows. The rest wait in the
 * Add row, so a first open is a short panel, not every action at once.
 */
export const QUICK_ACTION_START = 6;

/**
 * What the panel shows. With nothing saved, the starting set. With a saved
 * arrangement, that arrangement minus anything the member can no longer use,
 * so a permission lost later just hides its action.
 */
export function resolveQuickActions<K extends QuickActionKey>(
  saved: readonly string[] | null,
  available: readonly K[],
): K[] {
  if (!saved) return available.slice(0, QUICK_ACTION_START);
  const seen = new Set<K>();
  for (const key of saved) {
    const action = available.find((candidate) => candidate === key);
    if (action && !seen.has(action)) seen.add(action);
  }
  return [...seen].slice(0, QUICK_ACTION_LIMIT);
}

/*
  Kept on the phone, per member and chapter: an officer's panel in one chapter
  is not their panel in another. Syncing it to the account is a later step.
*/
const STORAGE_PREFIX = "frapp:quick-actions:v1";

export function quickActionsStorageKey(
  userId: string,
  chapterId: string | null,
): string {
  return `${STORAGE_PREFIX}:${userId}:${chapterId ?? "sole"}`;
}

/** The saved arrangement, or `null` when there is none or it can't be read. */
export async function readSavedQuickActions(
  userId: string,
  chapterId: string | null,
): Promise<string[] | null> {
  try {
    const raw = await AsyncStorage.getItem(
      quickActionsStorageKey(userId, chapterId),
    );
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((key): key is string => typeof key === "string")
      : null;
  } catch {
    return null;
  }
}
