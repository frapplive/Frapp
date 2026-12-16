import {
  configureKeptChatBackgrounds,
  forgetKeptChatBackgrounds,
  type KeptChatBackground,
} from "@repo/hooks/kept-chat-backgrounds";

/**
 * Where this browser keeps each channel's last background (#8037,
 * `@repo/hooks/kept-chat-backgrounds`): `localStorage`, read at once so a
 * reload into `?channel=` draws it from its first frame. Best-effort, as the
 * last channel is (`last-channel.ts`): a private window or a full quota reads
 * empty, and the conversation waits for its read as before.
 */
const PREFIX = "frapp.chat-backgrounds.";

function keyOf(userId: string, chapterId: string | null): string {
  return `${PREFIX}${userId}.${chapterId ?? "none"}`;
}

function read(userId: string, chapterId: string | null): KeptChatBackground[] {
  if (typeof window === "undefined") return [];
  try {
    const value = JSON.parse(
      window.localStorage.getItem(keyOf(userId, chapterId)) ?? "[]",
    ) as unknown;
    return Array.isArray(value)
      ? value.filter(
          (entry): entry is KeptChatBackground =>
            Array.isArray(entry) &&
            typeof entry[0] === "string" &&
            typeof entry[1] === "string",
        )
      : [];
  } catch {
    return [];
  }
}

export function keepChatBackgroundsInThisBrowser(): void {
  configureKeptChatBackgrounds({
    read,
    write: (userId, chapterId, entries) => {
      if (typeof window === "undefined") return;
      window.localStorage.setItem(
        keyOf(userId, chapterId),
        JSON.stringify(entries),
      );
    },
  });
}

/** Another account, or a sign-out: drop every member's kept backgrounds. */
export function clearKeptChatBackgrounds(): void {
  forgetKeptChatBackgrounds();
  if (typeof window === "undefined") return;
  try {
    const storage = window.localStorage;
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    /* Best-effort, as every read of it is. */
  }
}
