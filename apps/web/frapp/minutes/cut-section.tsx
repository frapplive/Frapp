"use client";

import type { ReactNode } from "react";
import { useMinutesShownRows } from "@repo/hooks/minutes-page";
import { LinkButton, SectionHeader } from "../ui/section-header";

/**
 * A section of the minutes that shows its first few, then Show all
 * (`minutesPreviewCuts`): what was decided, Tasks and People. `children`
 * draws the ones that show, in whatever holds them.
 */
export function CutSection<T>({
  title,
  count,
  action,
  rows,
  shown,
  children,
}: {
  title: string;
  count: string | number;
  action?: ReactNode;
  rows: readonly T[];
  shown: number;
  children: (rows: readonly T[]) => ReactNode;
}) {
  const { visible, cuts, moreLabel, toggleAll } = useMinutesShownRows(
    rows,
    shown,
  );
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader size="title" title={title} count={count} action={action} />
      {rows.length > 0 ? children(visible) : null}
      {cuts ? (
        <LinkButton
          track="minutes: more label"
          className="fr:self-start fr:pt-1"
          onClick={toggleAll}
        >
          {moreLabel}
        </LinkButton>
      ) : null}
    </section>
  );
}
