"use client";

import { useState } from "react";
import {
  drawHouse,
  houseWindows,
  type HouseCounts,
  type HouseDrawing,
  type HouseState,
} from "@repo/validation/house";

/**
 * The chapter house as web's and the phone's `House` paint it (#8609). It
 * remembers which windows it had lit, so a house that is already lit turns on
 * only what is new: your light when you join, a member's when they move in.
 * The drawing is the same object until the house changes, so a renderer
 * starts its motion when it does.
 */
export function useHouseDrawing(
  state: HouseState,
  counts: HouseCounts | null,
): HouseDrawing {
  const key = [
    state,
    counts?.home,
    counts?.total,
    counts?.yours,
    counts?.arrived,
  ].join("|");
  const draw = (before?: Turn): Turn => ({
    key,
    windows: houseWindows(state, counts),
    drawing: drawHouse(state, counts, before?.windows),
  });
  const [turn, setTurn] = useState<Turn>(() => draw());
  if (turn.key === key) return turn.drawing;
  // Set while rendering, React's pattern for state kept from the last render.
  const next = draw(turn);
  setTurn(next);
  return next.drawing;
}

type Turn = {
  key: string;
  windows: ReturnType<typeof houseWindows>;
  drawing: HouseDrawing;
};
