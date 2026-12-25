"use client";

import { useEffect, useRef, useState } from "react";
import { START_WORDS } from "@repo/validation";
import { foundingChannelNames } from "./founding";
import type { useChannels } from "./use-chat";

/**
 * What a new chapter or council gets, said while it is being made: a row
 * each, ticked off when it is true, a beat after the one before it. Founding a
 * chapter and starting a council wait the same way.
 */

export type MadeRow<Key extends string = string> = {
  key: Key;
  words: string;
  /**
   * The truth about it, never a script: `missed` is a read that failed, and
   * what comes next stands without it.
   */
  state: "doing" | "done" | "missed";
  /** The whole of it for a screen reader, which can't see the mark. */
  spoken: string;
};

/** One thing it gets: whether that is known yet, and whether it has it. */
export type MadeThing<Key extends string = string> = Pick<
  MadeRow<Key>,
  "key" | "words"
> & { known: boolean; has: boolean };

/** Who it is made by. */
export function youMade(
  person: string,
  title: string,
  known: boolean,
): MadeThing<"you"> {
  return {
    key: "you",
    words: person ? START_WORDS.asTitle(person, title) : title,
    known,
    has: true,
  };
}

/** The channels it came with, once it is `open`. */
export function channelsMade(
  open: boolean,
  channels: Pick<
    ReturnType<typeof useChannels>,
    "data" | "isPending" | "isSuccess"
  >,
): MadeThing<"channels"> {
  const count = channels.isSuccess
    ? foundingChannelNames(channels.data).length
    : 0;
  return {
    key: "channels",
    words: count ? START_WORDS.channels(count) : START_WORDS.channelsNamed,
    known: open && !channels.isPending,
    has: count > 0,
  };
}

export function useMadeRows<Key extends string>({
  things,
  up,
  made,
  waits,
  done,
}: {
  things: readonly MadeThing<Key>[];
  /** The step that says them is up. */
  up: boolean;
  /** It exists, so nothing here may keep its founder for long. */
  made: boolean;
  /** In ms: between two ticks, and the most it waits for what isn't known. */
  waits: { beat: number; longest: number };
  /** Everything was said. */
  done: () => void;
}) {
  const [ticked, setTicked] = useState(0);
  // Nothing is waited for any longer: what isn't known by now isn't there yet.
  const [waited, setWaited] = useState(false);
  const doneRef = useRef(done);
  useEffect(() => {
    doneRef.current = done;
  });

  const all = things.length;
  const next = things[ticked];
  const due = up && (!next || next.known || waited);
  useEffect(() => {
    if (!due) return;
    const timer = setTimeout(
      () => {
        if (ticked < all) setTicked(ticked + 1);
        else doneRef.current();
      },
      ticked === 0 ? 0 : waits.beat,
    );
    return () => clearTimeout(timer);
  }, [all, due, ticked, waits.beat]);

  // A read that never answers doesn't keep anyone.
  useEffect(() => {
    if (!made) return;
    const timer = setTimeout(() => setWaited(true), waits.longest);
    return () => clearTimeout(timer);
  }, [made, waits.longest]);

  const rows = things.map(({ key, words, has }, at): MadeRow<Key> => {
    const state = at >= ticked ? "doing" : has ? "done" : "missed";
    return {
      key,
      words,
      state,
      spoken: `${words}, ${START_WORDS.rowState[state]}`,
    };
  });
  return { rows, ticked };
}
