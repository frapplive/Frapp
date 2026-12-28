import { webLook } from "../look/web";
import type { LiveDotLook } from "./live-dot.look";
import type { LiveDotProps } from "./live-dot.model";

const uiClass = webLook<LiveDotLook>("live-dot");
const BREATHES_CLASS = "fr:animate-breathe fr:motion-reduce:animate-none";

/** A recording's dot, which breathes while it is live. */
export function LiveDot({ tone, label }: LiveDotProps) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={uiClass(
        "dot",
        { tone },
        tone === "live" ? BREATHES_CLASS : "",
      )}
    />
  );
}
