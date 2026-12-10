"use client";

import { useId } from "react";
import { usePledgeClasses } from "@repo/hooks";
import { vocab } from "@repo/org-archetypes";
import {
  DETAIL_LIST,
  DetailRow,
} from "@/components/members/member-detail-rows";
import { useChapterVocabulary } from "@/lib/hooks/use-chapter-vocabulary";

type Props = {
  /** Whether the sheet is open; the class list is read only while it is. */
  open: boolean;
  pledgeClassId: string | null;
};

/**
 * A member's pledge class on their profile sheet (#3939), read-only and named
 * in the chapter's own word (`vocab("class")`). A member with no class shows
 * nothing, so a chapter that keeps no classes never sees the section.
 *
 * Nobody changes a class or the order here (Paul, 2026-12-10, #6529): the
 * Directory's order view is the one place (`spec/behavior/members.md`
 * § Pledge classes). The typed order number is not shown, since it decides
 * nothing.
 */
export function MemberPledgeClassSection({ open, pledgeClassId }: Props) {
  const chapterWords = useChapterVocabulary();
  const classTerm = vocab("class", chapterWords);
  const headingId = useId();
  const classesQuery = usePledgeClasses({
    enabled: open && pledgeClassId !== null,
  });

  if (pledgeClassId === null) return null;

  const className =
    classesQuery.data?.find((entry) => entry.id === pledgeClassId)?.name ??
    null;

  return (
    <section className="mt-6 space-y-2" aria-labelledby={headingId}>
      <h3
        id={headingId}
        className="text-label font-semibold text-muted-foreground"
      >
        {classTerm}
      </h3>
      <dl className={DETAIL_LIST}>
        <DetailRow label={classTerm}>
          {className ?? (classesQuery.isPending ? "Loading" : "Not available")}
        </DetailRow>
      </dl>
    </section>
  );
}
