import type { SupportedStorage } from "@supabase/supabase-js";
import { AppState } from "react-native";
import * as Keychain from "./secure-store";
import { reportAuthFailure } from "./sentry/auth-failures";

/**
 * The one owner of the member's saved sign-in, and of the profile copy kept
 * beside it (`lib/launch/first-paint-cache.ts`) (#8738).
 *
 * **Memory answers.** Once a launch has read a value, and from the moment a
 * save or a sign-out starts, every read is answered from memory, so a save in
 * progress never reads as "no session" (#8725).
 *
 * **The keychain only has to survive the app.** A value is kept there as a
 * count under its key and the pieces under `<key>.0`, `<key>.1` and so on. A
 * save writes the new value whole under `<key>.next` first, reads it back, and
 * only then puts it in place, so stopping at any step (an update restarting
 * the app, the phone killing it) leaves the old value or the new one. The old
 * one is enough: Auth takes a refresh token again when it is the one just
 * before the newest. It is not enough two behind, when Auth ends the session,
 * which is why a save the keychain refused is tried again at the next opening,
 * and why the sign-in can be saved on a locked iPhone (`secure-store.ts`).
 *
 * **Older versions still read it.** What is under the key itself is laid out
 * as every build before this one wrote it, and a phone can run older
 * JavaScript again (a rolled back update, a move to another release ring,
 * expo-updates falling back to the store build). Changing the layout signs
 * those members out. Only a save cut short while it was being put in place is
 * unreadable to them, so the next launch here finishes it.
 */

/**
 * A keychain entry's size is limited by the phone, and 600 characters fit at
 * three bytes each in the 2,048 bytes every version takes.
 */
const PIECE_LENGTH = 600;

/** The waits between tries at a keychain that won't answer an open app. */
const READ_RETRY_WAITS_MS = [250, 500, 1_000, 2_000];

function toPieces(value: string): string[] {
  const pieces: string[] = [];
  let at = 0;
  do {
    let end = at + PIECE_LENGTH;
    // Never between the two halves of an emoji: a half isn't text by itself.
    if ((value.codePointAt(end - 1) ?? 0) > 0xffff) end -= 1;
    pieces.push(value.slice(at, end));
    at = end;
  } while (at < value.length);
  return pieces;
}

/** The value under `key`, or `null` when there isn't a whole one. */
async function readCopy(key: string): Promise<string | null> {
  const count = Number.parseInt((await Keychain.getItemAsync(key)) ?? "", 10);
  if (!(count > 0)) return null;
  const pieces: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const piece = await Keychain.getItemAsync(`${key}.${index}`);
    if (piece === null) return null;
    pieces.push(piece);
  }
  return pieces.join("");
}

/**
 * Deletes the pieces from `first` on. It looks for them rather than trusting
 * a count, and deletes the last one first, so a run that is cut short leaves
 * none behind that the next can't find.
 */
async function deletePieces(key: string, first: number): Promise<void> {
  let end = first;
  while ((await Keychain.getItemAsync(`${key}.${end}`)) !== null) end += 1;
  while (end > first) {
    end -= 1;
    await Keychain.deleteItemAsync(`${key}.${end}`);
  }
}

/**
 * Writes an entry afresh. An iPhone keeps an entry's old protection when it is
 * written over, so one saved by a build before #8771 would go on refusing
 * saves while the phone is locked.
 */
async function writeEntry(key: string, value: string): Promise<void> {
  await Keychain.deleteItemAsync(key);
  await Keychain.setItemAsync(key, value);
}

/** Not whole until the count lands, last. */
async function writeCopy(key: string, value: string): Promise<void> {
  const pieces = toPieces(value);
  // Written over, not afresh: a phone that refuses this has lost nothing.
  await Keychain.setItemAsync(key, "0");
  for (const [index, piece] of pieces.entries()) {
    await writeEntry(`${key}.${index}`, piece);
  }
  await writeEntry(key, String(pieces.length));
  await deletePieces(key, pieces.length);
}

async function deleteCopy(key: string): Promise<void> {
  await Keychain.deleteItemAsync(key);
  await deletePieces(key, 0);
}

const nextKey = (key: string) => `${key}.next`;

/**
 * Whether a save was cut short while it was replacing the value: a count of 0,
 * or pieces with no count, as the count is written afresh last. Only then does
 * the copy under `<key>.next` count. Beside a whole value, or where an older
 * version has since signed out and left no pieces, it is only a leftover.
 */
async function isHalfReplaced(key: string): Promise<boolean> {
  const count = await Keychain.getItemAsync(key);
  if (count !== null) return count === "0";
  return (await Keychain.getItemAsync(`${key}.0`)) !== null;
}

/** Puts the copy under `<key>.next` in place. False when it isn't whole. */
async function putNextInPlace(key: string): Promise<boolean> {
  const next = await readCopy(nextKey(key));
  if (next === null) return false;
  await writeCopy(key, next);
  await deleteCopy(nextKey(key));
  return true;
}

async function writeKept(key: string, value: string | null): Promise<void> {
  if (value === null) {
    // First, or a sign-out cut short would look like a save cut short.
    await deleteCopy(nextKey(key));
    await deleteCopy(key);
    return;
  }
  // The only whole copy is then the one this save is about to write over. An
  // entry that can't be read at all is replaced, which is what repairs it.
  if (await isHalfReplaced(key).catch(() => false)) await putNextInPlace(key);
  await writeCopy(nextKey(key), value);
  if (!(await putNextInPlace(key))) {
    throw new Error("The keychain didn't keep what it was given.");
  }
}

type Entry = {
  /** What the app holds. `undefined` until it is written, or read and found. */
  value: string | null | undefined;
  /** What the keychain is known to hold. `undefined` when it isn't known. */
  kept: string | null | undefined;
  /** The keychain's saves of this key, one after another. Never rejects. */
  saves: Promise<void>;
  retryingAtNextOpening: boolean;
  /** An open app has already waited for this key and got no answer. */
  unreadable: boolean;
};

const entries = new Map<string, Entry>();

function entryOf(key: string): Entry {
  let entry = entries.get(key);
  if (!entry) {
    entry = {
      value: undefined,
      kept: undefined,
      saves: Promise.resolve(),
      retryingAtNextOpening: false,
      unreadable: false,
    };
    entries.set(key, entry);
  }
  return entry;
}

const isOpen = () => AppState.currentState === "active";

function nextOpening(): Promise<void> {
  return new Promise((resolve) => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      subscription.remove();
      resolve();
    });
  });
}

function report(code: string, error: unknown): void {
  reportAuthFailure({ flow: "token_refresh", screen: "unknown", code, error });
}

/**
 * Reads the keychain until it answers. An iPhone started by a push or a
 * recording while it is locked refuses every read, and that is not "signed
 * out", so it waits for the member to open the app. An open app whose
 * keychain still won't answer goes to sign-in, and signing in replaces what
 * can't be read. It waits that long once a launch, not at every read.
 *
 * Each caller reads for itself: one native call that never comes back then
 * holds up only the caller that made it.
 */
async function readFromKeychain(
  key: string,
  entry: Entry,
): Promise<string | null> {
  for (let tries = 0; entry.value === undefined; tries += 1) {
    try {
      const halfReplaced = await isHalfReplaced(key);
      const kept = await readCopy(halfReplaced ? nextKey(key) : key);
      entry.unreadable = false;
      // A save or a sign-out that began during the read is newer.
      if (entry.value !== undefined) break;
      // Not remembered: nothing there is quick to ask about again.
      if (kept === null) return null;
      entry.value = kept;
      if (halfReplaced) save(key, entry);
      else entry.kept = kept;
    } catch (error) {
      const wait = READ_RETRY_WAITS_MS[tries];
      if (!isOpen()) {
        await nextOpening();
      } else if (entry.unreadable || wait === undefined) {
        if (!entry.unreadable) report("session_unreadable", error);
        entry.unreadable = true;
        return null;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, wait ?? READ_RETRY_WAITS_MS[0]),
      );
    }
  }
  return entry.value;
}

/** Brings the keychain up to the value held now, after any save before it. */
function save(key: string, entry: Entry): void {
  entry.saves = entry.saves.then(async () => {
    const value = entry.value;
    if (value === undefined || value === entry.kept) return;
    entry.kept = undefined;
    try {
      await writeKept(key, value);
      entry.kept = value;
    } catch (error) {
      // A locked phone refuses, which is no fault and lands at the next
      // opening. Refused in an open app, the app still works until it closes.
      if (isOpen()) report("session_save_failed", error);
      if (entry.retryingAtNextOpening) return;
      entry.retryingAtNextOpening = true;
      void nextOpening().then(() => {
        entry.retryingAtNextOpening = false;
        save(key, entry);
      });
    }
  });
}

/**
 * Storage for supabase-js's session. A write is done as soon as memory holds
 * it: a refresh or a sign-in never waits on the keychain, or fails with it.
 */
export const sessionStore = {
  async getItem(key) {
    const entry = entryOf(key);
    return entry.value !== undefined
      ? entry.value
      : readFromKeychain(key, entry);
  },

  setItem(key, value) {
    const entry = entryOf(key);
    entry.value = value;
    save(key, entry);
  },

  removeItem(key) {
    const entry = entryOf(key);
    entry.value = null;
    save(key, entry);
  },
} satisfies SupportedStorage;
