"use client";

import {
  backworkClassLabel,
  backworkClassLine,
  type BackworkClass,
} from "@repo/hooks";
import { PressedClassCard } from "../../ui/class-card";
import { backworkClassPath } from "./backwork-paths";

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
