"use client";

import {
  PLAN_MATRIX_WORDS as WORDS,
  planMatrixRows,
  planMatrixTitle,
} from "@repo/hooks/plan-billing-settings";
import { Chip } from "@repo/ui/web/chip";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";

/**
 * What the subscription unlocks (today's `PlanMatrix`, board `4d`): the
 * free modules as one row, then each paid module the app has a place for,
 * marked Pro. Every row is in Pro and only the first in Free, so each says
 * so in words rather than in two columns of dots; on a paid plan the Pro
 * column is the chapter's.
 */
export function BillingPlanTable({ onPaidPlan }: { onPaidPlan: boolean }) {
  const title = planMatrixTitle(onPaidPlan);
  return (
    <section aria-label={title} className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader
        title={title}
        count={onPaidPlan ? `${WORDS.pro} · ${WORDS.yours}` : undefined}
      />
      <Group>
        {planMatrixRows().map((row) => (
          <Row
            key={row.key}
            title={row.label}
            meta={
              row.pro
                ? `${WORDS.notIncluded(WORDS.free)} · ${WORDS.included(WORDS.pro)}`
                : `${WORDS.included(WORDS.free)} · ${WORDS.included(WORDS.pro)}`
            }
            trailing={row.pro ? <Chip label={WORDS.pro} tone="on" /> : null}
          />
        ))}
      </Group>
    </section>
  );
}
