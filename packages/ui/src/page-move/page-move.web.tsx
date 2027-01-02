"use client";

import NextLink from "next/link";
import {
  usePathname as useNextPathname,
  useRouter as useNextRouter,
  useSearchParams as useNextSearchParams,
} from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ComponentProps,
} from "react";

/**
 * How the app the kit is drawn in moves between its own pages (#9423).
 *
 * Next asks the web server for a page it hasn't fetched. When a new version
 * has gone out since this page loaded, the answer is the new build's and
 * Next loads the whole app again to show it, on a member's press. The shell
 * draws its pages itself and gives its moves here, so a press between them
 * asks the server nothing. Outside it (sign-in, an invite) there are none,
 * and the link and the router below are Next's own.
 */
export type PageMoves = {
  /** Whether the shell draws this address itself. */
  covers: (href: string) => boolean;
  /**
   * Goes there without the server. `false`: it didn't, so Next should.
   * `place` shows the page whole and as it was left, whatever is open.
   */
  go: (
    href: string,
    mode: "push" | "replace",
    at?: OpensAt | "place",
  ) => boolean;
  /** Fetches the page's code ahead of the move. */
  warm: (href: string) => void;
  /**
   * Makes what is opened large over the page (`Viewer`) a step of the
   * browser's Back, which then closes it and leaves the page as it is.
   * `onGone` runs once that step is left, by Back or by a move elsewhere.
   * Returns how to stop hearing of it.
   */
  openLarge: (id: string, onGone: () => void) => () => void;
  /** It was closed another way, so its step goes too. */
  closeLarge: (id: string) => void;
  /**
   * Calls `then` once the member has gone Back or Forward, and the page with
   * them. A step the app took itself (a pane closed, a form saved) isn't one.
   * Returns how to stop.
   */
  onBack: (then: () => void) => () => void;
};

export const PageMovesContext = createContext<PageMoves | null>(null);

/**
 * Where a press puts a conversation, which alone can go either way: it is
 * checked at the side from someone's card, and read in the middle from a
 * search. `result` is the middle too, for a result of a search the page has
 * open beside itself: the search stays at the side, and not the page.
 */
export type ConversationAt = "side" | "middle" | "result";

/**
 * A press that puts a record somewhere other than its kind opens. It says
 * which press it is, and the shell says where that is.
 */
export type NamedPress = "in-minutes" | "open-in-calendar";

/** What a press says of where what it opens goes. */
export type OpensAt = ConversationAt | NamedPress;

/** The address one of the shell's panes is at, which needn't be the browser's. */
export type PageAddress = {
  pathname: string;
  search: ReturnType<typeof useNextSearchParams>;
};

export const PageAddressContext = createContext<PageAddress | null>(null);

/**
 * The path and the query of the page this is drawn in. The shell can show two
 * pages at once and the browser names one of them, so a page in the shell
 * never asks the browser. Outside the shell they are Next's own.
 */
export function usePathname(): ReturnType<typeof useNextPathname> {
  const next = useNextPathname();
  return useContext(PageAddressContext)?.pathname ?? next;
}

export function useSearchParams(): ReturnType<typeof useNextSearchParams> {
  const next = useNextSearchParams();
  return useContext(PageAddressContext)?.search ?? next;
}

/**
 * Next's `Link`, which moves within the shell when the shell can. `at` says
 * where the press puts it, as `useOpen` does for a button.
 */
export function Link({
  href,
  at,
  prefetch,
  replace,
  onNavigate,
  ...rest
}: Omit<ComponentProps<typeof NextLink>, "href"> & {
  href: string;
  at?: OpensAt;
}) {
  const moves = useContext(PageMovesContext);
  return (
    <NextLink
      {...rest}
      href={href}
      replace={replace}
      prefetch={moves?.covers(href) ? false : prefetch}
      onNavigate={(event) => {
        let kept = false;
        onNavigate?.({
          preventDefault: () => {
            kept = true;
            event.preventDefault();
          },
        });
        if (!kept && moves?.go(href, replace ? "replace" : "push", at)) {
          event.preventDefault();
        }
      }}
    />
  );
}

/** Next's router, which moves within the shell when the shell can. */
export function useRouter(): ReturnType<typeof useNextRouter> {
  const router = useNextRouter();
  const moves = useContext(PageMovesContext);
  return useMemo(
    () =>
      moves
        ? {
            ...router,
            push: (href, options) => {
              if (!moves.go(href, "push")) router.push(href, options);
            },
            replace: (href, options) => {
              if (!moves.go(href, "replace")) router.replace(href, options);
            },
          }
        : router,
    [router, moves],
  );
}

/**
 * Opens an address where the press says it should go: a conversation at the
 * `side` of the page this is in, or in the `middle` with the page at its side.
 */
export function useOpen(): (href: string, at: OpensAt) => void {
  const router = useNextRouter();
  const moves = useContext(PageMovesContext);
  return useCallback(
    (href, at) => {
      if (!moves?.go(href, "push", at)) router.push(href);
    },
    [router, moves],
  );
}

/**
 * Gets pages ready ahead of a move, so the press waits on nothing: the
 * page's code where the shell draws it, else the page whole (`kind: "full"`
 * carries a page the server draws, not only its shell, #7605).
 */
export function usePrefetchPages(): (paths: readonly string[]) => void {
  const router = useNextRouter();
  const moves = useContext(PageMovesContext);
  return useCallback(
    (paths) => {
      for (const path of paths) {
        if (moves?.covers(path)) moves.warm(path);
        else router.prefetch(path, { kind: "full" });
      }
    },
    [router, moves],
  );
}
