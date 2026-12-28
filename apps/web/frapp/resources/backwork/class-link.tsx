"use client";

import {
  backworkClassLabel,
  backworkClassLine,
  type BackworkClass,
} from "@repo/hooks";
import { backworkClassPath } from "./backwork-paths";
import { PressedClassCard } from "@repo/ui/web/class-card";

/** A class's card, which goes to its files. */
export function ClassLink({ entry }: { entry: BackworkClass }) {
  return (
    <PressedClassCard
      track="Class in Backwork"
      label={backworkClassLabel(entry)}
      code={entry.code}
      name={entry.about ?? undefined}
      line={backworkClassLine(entry)}
      color={entry.color}
      href={backworkClassPath(entry.key)}
    />
  );
}
