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
