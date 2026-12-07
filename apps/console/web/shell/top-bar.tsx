import { useIsFetching } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigation } from "react-router";

/** A fetch shorter than this shows no bar: most answers land sooner, and a flash says nothing. */
export const BAR_AFTER_MS = 120;

/**
 * The thin bar across the top of the window. It is the console's only
 * loading sign: the page a person is on stays as it is while the next one
 * loads, or while what it shows is read again. Drawn while the router is on
 * its way to a page, or once any read has been out for `BAR_AFTER_MS`.
 */
export function TopBar() {
  const navigating = useNavigation().state !== "idle";
  const fetching = useIsFetching() > 0;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!fetching) return;
    const timer = setTimeout(() => setSlow(true), BAR_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [fetching]);
  return navigating || (fetching && slow) ? <div className="bar" role="progressbar" aria-label="Loading" /> : null;
}
