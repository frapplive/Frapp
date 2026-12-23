"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The token an emailed link carries in its fragment (`/withdraw#<token>`,
 * `/recruitment/confirm#<token>`). The browser never sends a fragment, so the
 * token reaches no server log and no analytics path; the page posts it in a
 * body.
 *
 * `undefined` until the page has read it, after the first paint (the server
 * never has the fragment), then the token or `null` when there is none.
 * With `drop`, the token also leaves the address bar once read, so a shared
 * screenshot or a copied link doesn't carry it.
 */
export function useFragmentToken({
  drop,
}: {
  drop: boolean;
}): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  // Read once: with `drop`, a second run of the effect (React's development
  // double run, a remount after an error's retry) would find the fragment
  // already gone and lose the token.
  const read = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (read.current === undefined) {
      read.current = window.location.hash.replace(/^#/, "").trim() || null;
    }
    setToken(read.current);
    if (drop && window.location.hash) {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}`,
      );
    }
  }, [drop]);
  return token;
}

/**
 * Keeps an emailed link's token aside, under the page's own `key`, while a
 * sign-in goes to Apple or Google, whose return keeps no fragment. Session
 * storage only: the token never rides a URL a server sees.
 */
export function keepTokenForReturn(key: string, token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(key, token);
  } catch {
    // Storage refused (a private window): they open the email's link again.
  }
}

/** The token a sign-in left aside, taken once. */
export function takeKeptToken(key: string): string | null {
  try {
    const token = window.sessionStorage.getItem(key);
    window.sessionStorage.removeItem(key);
    return token;
  } catch {
    return null;
  }
}

/**
 * The token of a page that asks for a sign-in itself: the link's own, or the
 * one `keepTokenForReturn` left aside, put back in the address. `undefined`
 * until it is read, `null` when there is none.
 */
export function useReturnedToken(key: string): string | null | undefined {
  const fragment = useFragmentToken({ drop: false });
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (fragment === undefined) return;
    const kept = fragment ?? takeKeptToken(key);
    if (!fragment && kept) {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}#${kept}`,
      );
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the fragment is read after the first paint
    setToken(kept);
  }, [fragment, key]);
  return token;
}
