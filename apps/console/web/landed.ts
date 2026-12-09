import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";

import { getJson } from "./api.js";

/** How a server write ended, as notice.ts words it. */
export interface Landed {
  kind: "ok" | "bad";
  words: string;
}

/**
 * The line a server write left when it redirected to this React page (`?done=`, notice.ts): read once from the
 * address, then taken off it, so a reload or Back does not say it again. A form sent without the app (no script) lands
 * this way; the app's own presses are told in JSON and say it in place.
 */
export function useLanded(): Landed | null {
  const [search, setSearch] = useSearchParams();
  const [notice, setNotice] = useState<Landed | null>(null);
  useEffect(() => {
    if (!search.has("done")) return;
    const asked = new URLSearchParams(search);
    const kept = new URLSearchParams(search);
    // notice.ts `NOTICE_PARAMS`: the code and its numbers. The page's own query stays.
    for (const key of ["done", "n", "start", "row", "again"]) kept.delete(key);
    setSearch(kept, { replace: true });
    void getJson<{ notice: Landed | null }>(`/notice.json?${asked.toString()}`)
      .then((body) => setNotice(body.notice))
      .catch(() => null);
  }, [search, setSearch]);
  return notice;
}
