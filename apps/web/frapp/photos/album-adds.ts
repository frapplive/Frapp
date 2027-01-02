"use client";

import { useSyncExternalStore } from "react";
import { keptKey } from "@repo/hooks/kept-drafts";
import { keptPickedFiles, useDropGonePicks } from "@repo/hooks/picked-files";
import { useClientScopeIfAny } from "@repo/hooks";
import type { AlbumAddEnd } from "@repo/hooks/add-to-album";
import { canTryAgain } from "@repo/hooks/error-copy";
import type { PickedUpload } from "./use-add-to-album";

export type LocalUpload = PickedUpload & { key: string };

/** What was picked for an album. */
export type AlbumPicks = {
  uploads: readonly LocalUpload[];
  /** Each picked channel photo, with the channel it was picked from. */
  picks: ReadonlyMap<string, string>;
};

const NO_PICKS: AlbumPicks = { uploads: [], picks: new Map() };

export const countPicks = ({ uploads, picks }: AlbumPicks): number =>
  uploads.length + picks.size;

export const bothPicks = (a: AlbumPicks, b: AlbumPicks): AlbumPicks => ({
  uploads: [...a.uploads, ...b.uploads],
  picks: new Map([...a.picks, ...b.picks]),
});

/** `from` cut in two: what is also in `of`, and the rest. */
function splitPicks(from: AlbumPicks, of: AlbumPicks) {
  const keys = new Set(of.uploads.map(({ key }) => key));
  const part = (inside: boolean): AlbumPicks => ({
    uploads: from.uploads.filter(({ key }) => keys.has(key) === inside),
    picks: new Map(
      [...from.picks].filter(([id]) => of.picks.has(id) === inside),
    ),
  });
  return { inside: part(true), rest: part(false) };
}

type AlbumAdds = {
  /** Picked and not sent, or sent and refused. */
  picked: AlbumPicks;
  /** On its way to the album now; null while nothing is. */
  going: AlbumPicks | null;
};

/** How a run ended. */
type AlbumRun = {
  /** How many of it went in: none when the add itself was refused. */
  added: number;
  /** What of it didn't, which is picked again; null when all of it did. */
  refused: {
    picks: AlbumPicks;
    why: unknown;
    /** At least some of it may go in on another try. */
    retryable: boolean;
  } | null;
  /** How many are picked now. */
  left: number;
};

/**
 * What one album's Add photos holds, and its sending, which goes on when the
 * pane has gone, as Upload's queue does (`@repo/hooks/resource-upload`).
 */
function makeAlbumAdds() {
  let state: AlbumAdds = { picked: NO_PICKS, going: null };
  const listeners = new Set<() => void>();
  const set = (change: Partial<AlbumAdds>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  };
  const count = () =>
    countPicks(state.picked) + (state.going ? countPicks(state.going) : 0);
  return {
    now: () => state,
    follow: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    change: (next: (picked: AlbumPicks) => AlbumPicks) =>
      set({ picked: next(state.picked) }),
    /** Lets go of what was picked and isn't on its way. */
    discard: () => set({ picked: NO_PICKS }),
    clear: () => set({ picked: NO_PICKS, going: null }),
    /**
     * Sends what is picked, or of it only what `again` holds. Null when it
     * sent nothing, or was let go of on the way. `stopped` tells `send` so.
     */
    start: async (
      send: (
        going: AlbumPicks,
        stopped: () => boolean,
      ) => Promise<AlbumAddEnd<LocalUpload, unknown>>,
      again?: AlbumPicks,
    ): Promise<AlbumRun | null> => {
      if (state.going) return null;
      const { inside: going, rest } = splitPicks(
        state.picked,
        again ?? state.picked,
      );
      if (countPicks(going) === 0) return null;
      set({ picked: rest, going });
      const stopped = () => state.going !== going;
      let added = 0;
      let refused: AlbumRun["refused"] = null;
      try {
        const end = await send(going, stopped);
        added = end.count;
        if (end.refused) {
          const { photos, why, retryable } = end.refused;
          const picks = { ...NO_PICKS, uploads: photos };
          refused = { picks, why, retryable };
        }
      } catch (why) {
        refused = { picks: going, why, retryable: canTryAgain(why) };
      }
      if (stopped()) return null;
      set({
        picked: refused ? bothPicks(refused.picks, state.picked) : state.picked,
        going: null,
      });
      return { added, refused, left: countPicks(state.picked) };
    },
    files: () =>
      state.picked.uploads.length + (state.going?.uploads.length ?? 0),
    unsaved: () => count() > 0,
  };
}

const keptAdds = keptPickedFiles(makeAlbumAdds);

/** An album's picks and what is on its way, the same wherever it is open. */
export function useAlbumAdds(albumId: string) {
  const { userId, chapterId } = useClientScopeIfAny();
  const adds = keptAdds.of(
    keptKey(userId, chapterId, `album-photos:${albumId}`),
  );
  return { adds, ...useSyncExternalStore(adds.follow, adds.now, adds.now) };
}

/**
 * Picks go with the album they were for, and so does what is on its way:
 * there is no other album they were meant for, and the files are still where
 * they were picked. `albums` is every album's id, null until they are read;
 * `onGone` is called for one that held something.
 */
export function useDropGoneAlbumAdds(
  albums: readonly string[] | null,
  onGone: () => void,
): void {
  useDropGonePicks(keptAdds, "album-photos", albums, {
    takeOver: (adds) => {
      if (adds.unsaved()) onGone();
    },
  });
}
