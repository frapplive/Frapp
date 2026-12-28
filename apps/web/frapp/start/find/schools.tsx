"use client";

import type { FindSchools, FoundSchool } from "@repo/hooks/use-typed-school";
import { FindRow, FindWords } from "@repo/ui/web/find-card";
import { Card } from "./cards";

/**
 * The schools on Frapp's own list that what is typed could be. A press is the
 * answer, and goes on.
 */
export function Schools({
  rows,
  behind,
  lit,
  lineId,
  onPick,
}: FindSchools & {
  lit: number | null;
  lineId: (index: number) => string;
  onPick: (school: FoundSchool) => void;
}) {
  return (
    <Card>
      <div data-testid="find-schools" aria-busy={behind}>
        {rows.map((school, index) => (
          <FindRow
            key={school.id}
            id={lineId(index)}
            track="find-chapter: pick a school"
            label={[school.name, school.short].filter(Boolean).join(", ")}
            lit={lit === index}
            ruled={index > 0}
            onClick={() => onPick(school)}
          >
            <FindWords title={school.name} detail={school.short} />
          </FindRow>
        ))}
      </div>
    </Card>
  );
}
