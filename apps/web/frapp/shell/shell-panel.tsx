"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  useActiveChapterId,
  useAskThreads,
  type AskThreadRow,
  type AskThreadStart,
} from "@repo/hooks";
import { useAskHost } from "../ask/ask-host";

/**
 * What the one panel beside the page shows (#8548; Paul, 2026-12-22: "make
 * the new button go to a sidebar view (full page is not right for this)").
 * A new object each time something is opened, so a pane already showing
 * takes the focus again.
 */
export type ShellPanelView =
  | { kind: "new" }
  | { kind: "thread"; key: string }
  /** All threads. `from` is the thread its back arrow returns to. */
  | { kind: "threads"; from: string };

/** The ways into the panel, and out of it. */
export interface ShellPanel {
  /** New: opens it, or closes it when it is what shows. */
  toggleNew: () => void;
  startThread: (start?: AskThreadStart) => void;
  openThread: (
    row: Pick<AskThreadRow, "key" | "conversationId" | "title">,
  ) => void;
  /** From the thread that shows. */
  openAllThreads: () => void;
  /** From All threads, back to the thread it was opened from. */
  backToThread: () => void;
  /** A thread was deleted in All threads: back never leads to it. */
  threadDeleted: (key: string) => void;
  close: () => void;
}

const ShellPanelContext = createContext<ShellPanel | null>(null);
const ShellPanelViewContext = createContext<ShellPanelView | null>(null);

/**
 * The ways into the panel, the same for as long as the shell is up, or null
 * outside it (a page rendered on its own in a spec). Which view shows is a
 * second context, so a page that only opens the panel (a conversation, an
 * event) isn't drawn again each time it changes.
 */
export function useShellPanel(): ShellPanel | null {
  return useContext(ShellPanelContext);
}

/** What the panel shows, or null while it is closed. */
export function useShellPanelView(): ShellPanelView | null {
  return useContext(ShellPanelViewContext);
}

/** The thread a view stands on, All threads' being the one behind it. */
const threadOf = (view: ShellPanelView | null): string | null =>
  view?.kind === "thread"
    ? view.key
    : view?.kind === "threads"
      ? view.from
      : null;

/**
 * The control that is being pressed, or the button whose menu holds it: the
 * menu is gone by the time the panel closes.
 */
function pressedNow(): HTMLElement | null {
  const active = document.activeElement;
  const menu = active?.closest('[role="menu"]');
  const pressed = menu
    ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "")
    : active;
  return pressed instanceof HTMLElement && pressed !== document.body
    ? pressed
    : null;
}

/**
 * Holds which view the panel shows, above every page, so moving between
 * pages keeps it. It is remembered and not addressed
 * (`spec/ui/web-dashboard/README.md` § Addresses): a reload closes it. A
 * thread belongs to one chapter and to a member with Frapp Intelligence, so
 * another chapter, or losing access, closes the panel; New is everyone's.
 */
export function ShellPanelProvider({ children }: { children: ReactNode }) {
  const threads = useAskThreads();
  const access = useAskHost()?.access ?? "unknown";
  const chapterId = useActiveChapterId();
  const [held, setHeld] = useState<{
    chapterId: string | null;
    view: ShellPanelView | null;
  }>({ chapterId, view: null });
  let { view } = held;
  // During render, so no pane is ever drawn for a thread that isn't theirs.
  if (
    held.chapterId !== chapterId ||
    (access === "no" && view !== null && view.kind !== "new")
  ) {
    view = null;
    setHeld({ chapterId, view });
  }
  const showing = useRef(view);
  useLayoutEffect(() => {
    showing.current = view;
  }, [view]);

  // What opened the panel takes the focus back when the panel closes with it,
  // as a dialog's does. A close that leaves the focus somewhere (a pane the
  // member opened in its place, a form it went to) leaves it there.
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (view !== null) return;
    const from = opener.current;
    opener.current = null;
    const lost =
      !document.activeElement || document.activeElement === document.body;
    if (lost && from?.isConnected) from.focus({ preventScroll: true });
  }, [view]);

  const panel = useMemo<ShellPanel>(() => {
    const show = (next: ShellPanelView | null) => {
      if (next && showing.current === null) opener.current = pressedNow();
      setHeld((was) => (was.view === next ? was : { ...was, view: next }));
    };
    return {
      toggleNew: () =>
        show(showing.current?.kind === "new" ? null : { kind: "new" }),
      startThread: (start) =>
        show({ kind: "thread", key: threads.startThread(start) }),
      openThread: (row) =>
        show({
          kind: "thread",
          // Opening reads a kept thread again, so the one already here is
          // only shown.
          key:
            row.key === threadOf(showing.current)
              ? row.key
              : threads.openThread(row),
        }),
      openAllThreads: () => {
        const from = threadOf(showing.current);
        if (from) show({ kind: "threads", from });
      },
      backToThread: () => {
        const key = threadOf(showing.current);
        if (key) show({ kind: "thread", key });
      },
      threadDeleted: (key) => {
        if (threadOf(showing.current) !== key) return;
        show({ kind: "threads", from: threads.startThread() });
      },
      close: () => show(null),
    };
  }, [threads]);

  return (
    <ShellPanelContext value={panel}>
      <ShellPanelViewContext value={view}>{children}</ShellPanelViewContext>
    </ShellPanelContext>
  );
}
