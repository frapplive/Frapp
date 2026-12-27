import { timing } from "@repo/theme/tokens";
import { useEffect, useState } from "react";

type Known = "slow" | "shown" | "failed";

/**
 * How a face's photo is coming along. What stands in for it (the letters, or
 * a symbol) shows only once the photo is slow or has failed, so a face that
 * loads at once never flashes them.
 */
export function usePhoto<Photo>(src: Photo | null | undefined) {
  const [seen, setSeen] = useState<{ src: Photo; is: Known } | null>(null);
  const is = seen && seen.src === src ? seen.is : null;
  useEffect(() => {
    if (!src) return;
    const slow = setTimeout(
      () => setSeen((was) => (was?.src === src ? was : { src, is: "slow" })),
      timing.photoSlow,
    );
    return () => clearTimeout(slow);
  }, [src]);
  const say = (now: Known) => () => {
    if (src) setSeen({ src, is: now });
  };
  return {
    photo: src && is !== "failed" ? src : null,
    without: !src || is === "slow" || is === "failed",
    onLoad: say("shown"),
    onError: say("failed"),
  };
}
