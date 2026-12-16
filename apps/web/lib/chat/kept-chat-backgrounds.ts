import {
  configureKeptChatBackgrounds,
  forgetKeptChatBackgrounds,
  keptChatBackgroundEntries,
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

function parsed(key: string): KeptChatBackground[] {
  return keptChatBackgroundEntries(
    JSON.parse(window.localStorage.getItem(key) ?? "[]"),
  );
}

function read(userId: string, chapterId: string | null): KeptChatBackground[] {
  if (typeof window === "undefined") return [];
  try {
    return parsed(keyOf(userId, chapterId));
  } catch {
    return [];
  }
}

/** Every kept key's entries: one account's, since another's are dropped. */
function readAny(): KeptChatBackground[] {
  if (typeof window === "undefined") return [];
  try {
    return ownKeys().flatMap(parsed);
  } catch {
    return [];
  }
}

function ownKeys(): string[] {
  const storage = window.localStorage;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  return keys;
}

export function keepChatBackgroundsInThisBrowser(): void {
  configureKeptChatBackgrounds({
    read,
    readAny,
    write: (userId, chapterId, entries) => {
      if (typeof window === "undefined") return;
      window.localStorage.setItem(
        keyOf(userId, chapterId),
        JSON.stringify(entries),
      );
    },
  });
}

/**
 * Another account, or a sign-out: drop every member's kept backgrounds. Not a
 * chapter switch: they are kept per chapter, as on the phone.
 */
export function clearKeptChatBackgrounds(): void {
  forgetKeptChatBackgrounds();
  if (typeof window === "undefined") return;
  try {
    for (const key of ownKeys()) window.localStorage.removeItem(key);
  } catch {
    /* Best-effort, as every read of it is. */
  }
}
