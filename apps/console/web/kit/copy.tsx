import { useEffect, useState } from "react";

import { Icon } from "./icon.js";

/** How long a copy button says "Copied". */
const SAID_MS = 1_600;

/**
 * A button that puts `text` on the clipboard, and says so for a moment in its own name. `label` is what it copies:
 * "Copy the address". A browser without a clipboard leaves it out: no button that cannot work.
 */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), SAID_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  if (typeof navigator === "undefined" || !navigator.clipboard) return null;
  const said = copied ? "Copied" : label;
  return (
    <button
      type="button"
      className={`ib cpy${copied ? " done" : ""}`}
      aria-label={said}
      title={said}
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => {},
        );
      }}
    >
      <Icon name={copied ? "check" : "copy"} />
    </button>
  );
}
