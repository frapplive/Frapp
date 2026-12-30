import { timing } from "@repo/theme/tokens";
import { RUNNING_VERSION } from "./version";

/**
 * What this tab writes down before the page goes, for the next page to
 * record: a reload stops every timer and takes the wait it caused with it,
 * so without this a move that loaded the whole app again reads as a quick
 * start and nothing says it was slow (#7604's timer missed them all).
 */
export type ReloadNote = {
  /**
   * `away`: the app loaded a new version by itself. `press`: a move loaded
   * the whole app again. `ring`: it moved to its member's release ring.
   * `error`: Reload on the error page. `code`: a deploy had taken away the
   * code of the page a press opened.
   */
  how: "away" | "press" | "ring" | "error" | "code";
  /** The build that was running. */
  version: string;
  /** Epoch ms: when it was pressed, or when the app reloaded itself. */
  at: number;
  /** The screen the member was on. */
  from: string | null;
  /** How long they had been away. */
  awayMs?: number;
  /** Epoch ms: when the page went. */
  leftAt: number;
};

const NOTE_KEY = "frapp.reload";
const TRIED_KEY = "frapp.reloaded-for";

function store(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    store()?.setItem(key, value);
  } catch {
    // A full or refused store: the reload goes unrecorded.
  }
}

/** The note in the store, which only this page can have left. */
function left(): ReloadNote | null {
  try {
    return JSON.parse(store()?.getItem(NOTE_KEY) ?? "null") as ReloadNote;
  } catch {
    return null;
  }
}

/** The first reason a page gives for going stands: a press is behind most. */
export function noteReload(note: Omit<ReloadNote, "version" | "leftAt">): void {
  if (note.how === "press" && (left()?.how ?? "press") !== "press") return;
  write(
    NOTE_KEY,
    JSON.stringify({
      ...note,
      version: RUNNING_VERSION,
      leftAt: Date.now(),
    } satisfies ReloadNote),
  );
}

/** Loads the app again, and says why. */
export function reloadFor(how: "ring" | "error"): void {
  noteReload({ how, at: Date.now(), from: null });
  window.location.reload();
}

/** The note the last page left, once. */
export function takeReloadNote(now: number = Date.now()): ReloadNote | null {
  const note = left();
  try {
    store()?.removeItem(NOTE_KEY);
  } catch {
    // Nothing was read from it either.
  }
  return note && now - note.at <= timing.reloadNoteLasts ? note : null;
}

/** The build this tab last reloaded itself for. */
export function triedVersion(): string | null {
  try {
    return store()?.getItem(TRIED_KEY) ?? null;
  } catch {
    return null;
  }
}

export function noteTriedVersion(version: string): void {
  write(TRIED_KEY, version);
}
