"use client";

import { SETTINGS_WINDOW_WORDS, useMyReleaseRing } from "@repo/hooks";
import { Chip } from "../ui/chip";

/**
 * The foot of the Settings list: the version this browser runs, and Beta for
 * a member on that ring (#7339). A build with no version of its own (staging,
 * a local one) leaves the line out, unless there is the tag to show.
 */
export function VersionLine() {
  const version = process.env.NEXT_PUBLIC_FRAPP_VERSION;
  const beta = useMyReleaseRing().data === "beta";
  if (!version && !beta) return null;
  return (
    <div className="fr:flex fr:min-h-row-compact fr:shrink-0 fr:items-center fr:gap-2 fr:border-t fr:border-line fr:px-6">
      <span className="fr:text-meta fr:text-text-faint fr:tabular-nums">
        {SETTINGS_WINDOW_WORDS.version(version)}
      </span>
      {beta ? <Chip>{SETTINGS_WINDOW_WORDS.beta}</Chip> : null}
    </div>
  );
}
