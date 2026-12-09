"use client";

import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";

type ShellWide = {
  /** A page asked for the window: the sidebar is folded to its rail. */
  wide: boolean;
  setWide: (wide: boolean) => void;
};

const ShellWideContext = createContext<ShellWide>({
  wide: false,
  setWide: () => undefined,
});

/**
 * Full width (R4File's control): a page that holds one thing to read, a
 * file, can give it the window. The shell folds the sidebar to its rail
 * while it asks, and the page's pane takes the room; pressing again gives it
 * back. Nothing slides over the page, as at every other width (R15Shell).
 *
 * R4FileWide keeps the full sidebar and tucks away the chat pane beside the
 * file instead. The shell draws no chat pane beside Resources, so plan 242
 * folds the sidebar until there is one to tuck (`chapter-docs.md` § 3C7).
 *
 * Only the page that asked holds it: leaving that page (or closing it) gives
 * the sidebar back, so no other page opens folded.
 */
export function ShellWideProvider({ children }: { children: ReactNode }) {
  const [wide, setWide] = useState(false);
  const value = useMemo(() => ({ wide, setWide }), [wide]);
  return <ShellWideContext value={value}>{children}</ShellWideContext>;
}

/** Whether the page has the window, and the switch for it. */
export function useShellWide(): ShellWide {
  const shell = use(ShellWideContext);
  const { setWide } = shell;
  // The page that asked gives the window back as it goes.
  useEffect(() => () => setWide(false), [setWide]);
  return shell;
}

/** For the shell: whether a page asked for the window. */
export function useShellWideState(): boolean {
  return use(ShellWideContext).wide;
}
