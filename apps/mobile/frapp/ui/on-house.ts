import { createContext, useContext } from "react";

/**
 * Whether the drawn house is behind this: the screens before the app. A field
 * and a quiet button stand on floors of their own there (`color.onHouseField`,
 * `color.onHouseButton`), since the picture moves behind them.
 */
const OnHouse = createContext(false);

export const OnHouseProvider = OnHouse.Provider;

export function useOnHouse(): boolean {
  return useContext(OnHouse);
}
