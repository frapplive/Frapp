"use client";

import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useSyncExternalStore,
} from "react";
import { BARE_ROOM } from "@repo/hooks/start-house";
import { useListChapters } from "@repo/hooks/use-chapters";
import { START_WORDS } from "@repo/validation";
import { HOME_PATH } from "../../routes";
import { Stage } from "../stage";
import { useRouter } from "@repo/ui/web/page-move";

/** Marks the history entries where a first chapter was looked for. */
const FIRST = "frappFirstChapter";

const entry = () => window.history.state as Record<string, unknown> | null;
const isFirst = () => entry()?.[FIRST] === true;
function onMove(moved: () => void) {
  window.addEventListener("popstate", moved);
  return () => window.removeEventListener("popstate", moved);
}

/**
 * Find your chapter, for as long as there is none. Once they have started or
 * joined one, the page they found it on is over: Back to it, or a reload of
 * it, goes into the app, where it would have asked for another chapter. Asked
 * for from the app it is a new page, and does.
 */
export function FirstFind({ children }: { children: ReactNode }) {
  const router = useRouter();
  // Find asks for them. This only reads the answer.
  const { data } = useListChapters({ enabled: false });
  const has = Array.isArray(data) ? data.length > 0 : null;
  const first = useSyncExternalStore(onMove, isFirst, () => false);
  const over = has === true && first;
  // Before a step of Find's puts up an entry of its own, which says it too.
  useLayoutEffect(() => {
    if (has !== false) return;
    window.history.replaceState({ ...entry(), [FIRST]: true }, "");
  }, [has]);
  useEffect(() => {
    if (over) router.replace(HOME_PATH);
  }, [over, router]);
  if (!over) return children;
  return (
    <Stage step="over" label={START_WORDS.brand} view={BARE_ROOM}>
      {null}
    </Stage>
  );
}
