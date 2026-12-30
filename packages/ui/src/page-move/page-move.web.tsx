"use client";

import NextLink from "next/link";
import { useRouter as useNextRouter } from "next/navigation";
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
  /** Goes there without the server. `false`: it didn't, so Next should. */
  go: (href: string, mode: "push" | "replace") => boolean;
  /** Fetches the page's code ahead of the move. */
  warm: (href: string) => void;
};

export const PageMovesContext = createContext<PageMoves | null>(null);

/** Next's `Link`, which moves within the shell when the shell can. */
export function Link({
  href,
  prefetch,
  replace,
  onNavigate,
  ...rest
}: Omit<ComponentProps<typeof NextLink>, "href"> & { href: string }) {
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
        if (!kept && moves?.go(href, replace ? "replace" : "push")) {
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
