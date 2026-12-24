"use client";

import { createContext, useContext } from "react";

/**
 * Whether the drawn house is behind this: the pages before the app. A field
 * and a quiet button stand on floors of their own there
 * (`--color-on-house-field`, `--color-on-house-button`), since the picture
 * moves behind them, and every control is as tall as a finger. What floats
 * over such a page (a dialog) is off the house again.
 */
const OnHouse = createContext(false);

export const OnHouseProvider = OnHouse.Provider;

export function useOnHouse(): boolean {
  return useContext(OnHouse);
}
