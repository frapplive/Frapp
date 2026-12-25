"use client";

/**
 * How a screen before the app uses the house behind it, the same on web and
 * the phone. Each app mounts the one drawing (`packages/house-scene`) in its
 * `frapp/house/house.tsx` and hands it here.
 *
 * A subpath export (`@repo/hooks/house-behind`), like `./founding`.
 */

import { useCallback, useEffect, useState } from "react";
import type { HouseLink } from "@repo/house-scene/link";
import type { HouseFrame, HouseRoom, HouseView } from "@repo/house-scene/view";

/** The longest the words stay away while the drawing gets somewhere. */
export const WORDS_WAIT_MS = 4_000;

/**
 * - `opening`: the drawing is on its way;
 * - `up`: it is on the screen;
 * - `gone`: it can't be drawn here, and nothing waits for it.
 */
export type HouseStage = "opening" | "up" | "gone";

/** Where a screen stands: out on the street, or in one of the rooms. */
export type HouseWhere = "street" | HouseRoom;

export type HouseBehind = {
  stage: HouseStage;
  /** Where the drawing says you are standing (`houseSpot`), once it has said. */
  standing: string | null;
  /**
   * A screen with the house behind it is in front, until the returned call:
   * where it stands, or null when it isn't known yet which house it is.
   */
  enter: (where: HouseWhere | null) => () => void;
  link: Pick<HouseLink, "show" | "leaveFree" | "finish">;
};

export const houseSpot = ({
  place,
  room,
}: Pick<HouseView, "place" | "room">): string => `${place} ${room}`;

/**
 * Shows `view` behind this screen while the screen is in front, in the part
 * of the window its words leave `free` (null until they have been measured).
 * With no view the house stays as it is, or stays away if it wasn't up.
 *
 * `arrived` is whether you are standing where `view` says, so a screen keeps
 * its words and fields away during the walk in. It is never false for long,
 * and never while there is no drawing: nobody is kept out by a picture.
 */
export function useScreenOnHouse(
  behind: HouseBehind | null,
  inFront: boolean,
  view: HouseView | null,
  free: HouseFrame | null,
): { arrived: boolean; hurry: () => void } {
  const { enter, link } = (inFront && behind) || {};
  const where: HouseWhere | null =
    view && (view.place === "room" ? view.room : "street");
  useEffect(() => enter?.(where), [enter, where]);

  // By what they say, since a screen puts both together afresh on every render.
  const freeNow = free && JSON.stringify(free);
  useEffect(() => {
    if (freeNow) link?.leaveFree(JSON.parse(freeNow) as HouseFrame);
  }, [link, freeNow]);
  const viewNow = view && JSON.stringify(view);
  useEffect(() => {
    if (viewNow) link?.show(JSON.parse(viewNow) as HouseView);
  }, [link, viewNow]);

  const here = view && houseSpot(view);
  const walking =
    here !== null && behind?.stage === "up" && behind.standing !== here;
  const [overdue, setOverdue] = useState<string | null>(null);
  useEffect(() => {
    if (!walking) return;
    const timer = setTimeout(() => setOverdue(here), WORDS_WAIT_MS);
    return () => {
      clearTimeout(timer);
      setOverdue(null);
    };
  }, [walking, here]);

  const hurry = useCallback(() => link?.finish(), [link]);
  return { arrived: !walking || overdue === here, hurry };
}
