"use client";

import {
  PROFILE_RECORDS_WORDS as WORDS,
  type PointLine,
} from "@repo/hooks/profile-records";
import { KindDay } from "@repo/ui/web/kind-mark";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";

/** Every line behind someone's points: its day on its kind's color, and its amount. */
export function PointLines({ lines }: { lines: readonly PointLine[] }) {
  return (
    <Group aria-label={WORDS.history}>
      {lines.map((line) => (
        <Row
          key={line.id}
          wrap
          lead={<KindDay color={line.color} day={line.day} />}
          title={line.title}
          meta={line.meta || undefined}
          label={line.spoken}
          trailing={
            <span
              aria-hidden="true"
              className="fr:text-body fr:font-bold fr:tabular-nums fr:text-text"
            >
              {line.amount}
            </span>
          }
        />
      ))}
    </Group>
  );
}
