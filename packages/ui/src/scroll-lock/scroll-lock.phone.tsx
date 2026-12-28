import { createContext, useContext } from "react";

/**
 * Stops the screen's scrolling, and gives it back, for what a finger moves up
 * and down on it: a row held by its grip. Outside a screen it does nothing.
 */
const ScrollLock = createContext<(locked: boolean) => void>(() => {});
export const ScrollLockProvider = ScrollLock.Provider;
export const useScrollLock = () => useContext(ScrollLock);
