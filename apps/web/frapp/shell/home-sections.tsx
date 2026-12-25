"use client";

import { HomePlacesProvider, type HomePlaces } from "@repo/hooks/home-places";
import { AskRows } from "./ask-rows";
import { AwayCard } from "./away-card";
import { NeedsYou } from "./needs-you";
import { NowOrNext } from "./now-or-next";
import { SetupRow } from "./setup-row";

/**
 * What the sidebar shows over the channels (#8304, #8301): a new chapter's
 * setup (#6563), then While you were away (#8298), then what is on or next as
 * tickets, then Needs you as notes, then Frapp Intelligence with the member's
 * latest threads (#8548). The tickets and the notes are the ones the phone's
 * Chat and Chapter tabs draw, a size smaller (#9142). They scroll
 * with the list, and each is not there at all while it has nothing. While its
 * reads are out it holds the room it took last time (`HomePlace`).
 */
export function HomeSections({ places }: { places: HomePlaces }) {
  return (
    // Their rows' menus are their own: a right click here isn't the
    // list's, which opens its filters.
    <div
      className="fr:flex fr:shrink-0 fr:flex-col fr:has-[>*:not(:empty)]:pb-1"
      onContextMenu={(event) => event.stopPropagation()}
    >
      <HomePlacesProvider value={places}>
        <SetupRow />
        {places.waiting ? null : <AwayCard />}
        <NowOrNext />
        <NeedsYou />
        <AskRows />
      </HomePlacesProvider>
    </div>
  );
}
