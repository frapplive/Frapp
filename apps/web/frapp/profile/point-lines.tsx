"use client";

import {
  PROFILE_RECORDS_WORDS as WORDS,
  type PointLine,
  type PointSource,
} from "@repo/hooks/profile-records";
import { KindDay } from "@repo/ui/web/kind-mark";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { eventWebHref } from "@repo/validation";
import { serviceEntryAddress } from "../shell/pages";
import { taskPagePath } from "../tasks/task-paths";

/**
 * Every line behind someone's points: its day on its kind's color, its amount,
 * and a way to what it was for. `opensService`: a service entry opens only for
 * the member who logged it, while the chapter has hours on.
 */
export function PointLines({
  lines,
  opensService = false,
}: {
  lines: readonly PointLine[];
  opensService?: boolean;
}) {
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
          track="Points line"
          href={hrefOf(line.source, opensService)}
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

function hrefOf(
  source: PointSource | null,
  opensService: boolean,
): string | undefined {
  switch (source?.kind) {
    case "event":
      return eventWebHref(source.id);
    case "task":
      return taskPagePath(source.id);
    case "service":
      return opensService
        ? serviceEntryAddress(source.id, "points")
        : undefined;
  }
}
