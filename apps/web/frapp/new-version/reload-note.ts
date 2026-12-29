import { timing } from "@repo/theme/tokens";
import { RUNNING_VERSION } from "./version";

/**
 * What this tab writes down before the page goes, for the next page to
 * record: a reload stops every timer and takes the wait it caused with it,
 * so without this a move that loaded the whole app again reads as a quick
 * start and nothing says it was slow (#7604's timer missed them all).
 */
export type ReloadNote = {
  /** `away`: the app loaded a new version by itself. `press`: a press did it. */
  how: "away" | "press";
  /** The build that was running. */
  version: string;
  /** Epoch ms: when it was pressed, or when the app reloaded itself. */
  at: number;
  /** The screen the member was on. */
  from: string | null;
  /** How long they had been away. */
  awayMs?: number;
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

export function noteReload(note: Omit<ReloadNote, "version">): void {
  write(NOTE_KEY, JSON.stringify({ ...note, version: RUNNING_VERSION }));
}

/** The note the last page left, once. */
export function takeReloadNote(now: number = Date.now()): ReloadNote | null {
  try {
    const raw = store()?.getItem(NOTE_KEY);
    if (!raw) return null;
    store()?.removeItem(NOTE_KEY);
    const note = JSON.parse(raw) as ReloadNote;
    return now - note.at <= timing.reloadNoteLasts ? note : null;
  } catch {
    return null;
  }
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
