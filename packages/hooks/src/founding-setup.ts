import { useEffect, useEffectEvent, useState } from "react";
import { FOUND_WORDS } from "@repo/validation";
import { foundingChannelChips } from "./founding";

/**
 * The chapter being set up (#8311): what the founder watches between Open
 * <chapter> and the open house, on both apps. Paul, 2026-12-19: "We could
 * show frapp in use or a chapter being set up as something waits."
 *
 * Every row is something the chapter now has, read from the chapter, never a
 * script: the founder as its President once it exists, its channels once
 * they are read, and the founder's invite link once it is made. A row's mark
 * is the truth about it, so a slow link shows dots for as long as it is slow.
 */
export type FoundingSetupRow = {
  key: string;
  kind: "founder" | "channel" | "more" | "link";
  /**
   * The founder's name (null before it is read) or a channel's. For `more`,
   * `count` says how many channels the rows above leave out.
   */
  name: string | null;
  count?: number;
  /** `missed`: it couldn't be made here; the screen it belongs to says so. */
  state: "doing" | "done" | "missed";
};

export type FoundingSetupFacts = {
  /** The founder's own name; null until it is read. */
  founder: string | null;
  /** The chapter exists and is this session's. */
  made: boolean;
  /**
   * The chapter's channels by name, as `foundingChannelNames` lists them;
   * null until they are read, empty when the read failed.
   */
  channels: readonly string[] | null;
  /** `useFounderChapterLink`'s state. */
  link: "ready" | "waiting" | "failed";
};

/**
 * The rows, in the order the chapter gets them. Nothing is ever put in above
 * a row already drawn: the channels wait for the chapter, and the link's row
 * waits for the channels, whichever read answers first.
 */
export function foundingSetupRows(
  facts: FoundingSetupFacts,
): FoundingSetupRow[] {
  const rows: FoundingSetupRow[] = [
    {
      key: "founder",
      kind: "founder",
      name: facts.founder,
      state: facts.made ? "done" : "doing",
    },
  ];
  if (!facts.made || facts.channels === null) return rows;
  const { chips, more } = foundingChannelChips(facts.channels);
  for (const name of chips) {
    rows.push({ key: `channel:${name}`, kind: "channel", name, state: "done" });
  }
  if (more > 0) {
    rows.push({
      key: "more",
      kind: "more",
      name: null,
      count: more,
      state: "done",
    });
  }
  rows.push({
    key: "link",
    kind: "link",
    name: null,
    state:
      facts.link === "ready"
        ? "done"
        : facts.link === "failed"
          ? "missed"
          : "doing",
  });
  return rows;
}

/**
 * What a row says on both apps: its title, the line under it (the founder's
 * title), and the whole of it with its state for a screen reader, which
 * can't see the mark at the row's end.
 */
export function foundingSetupRowWords(row: FoundingSetupRow): {
  title: string;
  meta?: string;
  spoken: string;
} {
  const title =
    row.kind === "founder"
      ? (row.name ?? FOUND_WORDS.you)
      : row.kind === "channel"
        ? (row.name ?? "")
        : row.kind === "more"
          ? FOUND_WORDS.moreChannels(row.count ?? 0)
          : FOUND_WORDS.inviteLink;
  const meta = row.kind === "founder" ? FOUND_WORDS.founderTitle : undefined;
  return {
    title,
    meta,
    spoken: [title, meta, FOUND_WORDS.setupState[row.state]]
      .filter(Boolean)
      .join(", "),
  };
}

/** Nothing more is coming: the chapter is made and each read has answered. */
export function foundingSetupSettled(facts: FoundingSetupFacts): boolean {
  return facts.made && facts.channels !== null && facts.link !== "waiting";
}

export type FoundingSetupPace = {
  readonly between: number;
  readonly hold: number;
  readonly longest: number;
};

/**
 * The screen's pace, in milliseconds. Rows arrive one at a time, `between`
 * apart, so four answers landing in the same moment still read as four
 * things; the finished list stays `hold` before the house takes over.
 * `longest` is the most the screen waits on a read once the chapter exists:
 * the house, the channels and Bring them in all stand without it, and the
 * way back is held here, so a read that never answers must not keep the
 * founder.
 */
export const FOUNDING_SETUP_PACE: FoundingSetupPace = {
  between: 350,
  hold: 800,
  longest: 8000,
};

/**
 * The rows to draw now, and the moment to move on. `onDone` is called once:
 * when every row is drawn and settled and has been held, or `longest` after
 * the chapter was made, whichever comes first. A read that failed or never
 * answered is recorded where every failed request is (`request-failed`).
 * `pace` is the screen's own; a spec of a page that only passes through
 * gives a quick one.
 */
export function useFoundingSetup(
  facts: FoundingSetupFacts,
  onDone: () => void,
  pace: FoundingSetupPace = FOUNDING_SETUP_PACE,
): FoundingSetupRow[] {
  const rows = foundingSetupRows(facts);
  const [shown, setShown] = useState(1);
  const [left, setLeft] = useState(false);
  const leave = useEffectEvent(() => {
    if (left) return;
    setLeft(true);
    onDone();
  });

  const waiting = shown < rows.length;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(
      () => setShown((count) => count + 1),
      pace.between,
    );
    return () => clearTimeout(timer);
  }, [waiting, shown, pace.between]);

  const finished = foundingSetupSettled(facts) && !waiting;
  useEffect(() => {
    if (!finished) return;
    const timer = setTimeout(leave, pace.hold);
    return () => clearTimeout(timer);
  }, [finished, pace.hold]);

  const { made } = facts;
  useEffect(() => {
    if (!made) return;
    const timer = setTimeout(leave, pace.longest);
    return () => clearTimeout(timer);
  }, [made, pace.longest]);

  return rows.slice(0, shown);
}
