"use client";

import { useEffect, useRef } from "react";

/**
 * The foot of a list that reads a page at a time: calls `onReach` as it comes
 * near the window. Key it by how many rows there are, so a page too short to
 * push it away reaches the next one, and leave it out once a page has failed:
 * it would ask again at once, forever.
 */
export function MoreSentinel({ onReach }: { onReach: () => void }) {
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = foot.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onReach();
      },
      { rootMargin: "240px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [onReach]);
  return <div ref={foot} aria-hidden="true" className="fr:h-px" />;
}
