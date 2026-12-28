"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { useAccessibleChapters } from "@repo/hooks";
import { SPACE_LINK_PARAM, SWITCH_CHAPTER_FAILED } from "@repo/validation";
import { goOnTo } from "@/lib/go-on";
import { errorToast } from "@repo/ui/web/toast";

type Memberships = Readonly<
  NonNullable<ReturnType<typeof useAccessibleChapters>["data"]>
>;

/**
 * An address that names its space (`spaceLink`, in our emails) opens there:
 * someone in a chapter and a council lands in the one the email is about.
 * Answers whether the gate should hold while that happens. A space the person
 * isn't in, or one that is open already, only comes off the address.
 */
export function useSpaceFromLink({
  memberships,
  activeChapterId,
  storeRead,
  select,
}: {
  memberships: Memberships | undefined;
  activeChapterId: string | null;
  storeRead: boolean;
  select: (chapterId: string) => Promise<boolean>;
}): boolean {
  // Null while the server draws, whose first frame the browser has to match.
  const named = useSyncExternalStore(noChanges, namedSpace, () => null);
  const [settled, setSettled] = useState(false);
  const asked = settled ? null : named;
  const switching = useRef(false);

  useEffect(() => {
    if (!asked || !storeRead || !memberships || switching.current) return;
    const rest = new URL(window.location.href);
    rest.searchParams.delete(SPACE_LINK_PARAM);
    const here = `${rest.pathname}${rest.search}${rest.hash}`;
    const stay = () => {
      window.history.replaceState(null, "", here);
      setSettled(true);
    };
    if (
      asked === activeChapterId ||
      !memberships.some((row) => row.chapter_id === asked)
    ) {
      stay();
      return;
    }
    switching.current = true;
    void select(asked).then((opened) => {
      // A full load: every read so far belongs to the space left.
      if (opened) {
        goOnTo(here);
        return;
      }
      switching.current = false;
      errorToast({ line: SWITCH_CHAPTER_FAILED });
      stay();
    });
  }, [asked, storeRead, memberships, activeChapterId, select]);

  return asked !== null;
}

function namedSpace(): string | null {
  return new URLSearchParams(window.location.search).get(SPACE_LINK_PARAM);
}

/** The address a load opened on is the only one read. */
function noChanges(): () => void {
  return () => undefined;
}
