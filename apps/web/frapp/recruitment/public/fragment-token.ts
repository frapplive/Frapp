"use client";

import { useEffect, useState } from "react";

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
  useEffect(() => {
    const read = window.location.hash.replace(/^#/, "").trim();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the fragment exists only in the browser, after hydration
    setToken(read || null);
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
