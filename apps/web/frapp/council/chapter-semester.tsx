import {
  COUNCIL_EVENT_WORDS as WORDS,
  councilCount,
  councilEventDay,
  councilSemester,
  type CouncilEventChapterDetail,
} from "@repo/hooks/council-events";
import { useNowDate } from "@repo/hooks/use-now";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { councilEventWebHref } from "@repo/validation";

/**
 * What a chapter was asked to send this semester, and whether it did. Each
 * event opens.
 */
export function ChapterSemester({
  detail,
  at,
  counted = false,
}: {
  detail: Pick<CouncilEventChapterDetail, "semester">;
  /** The event it is read from, which has nowhere to go. */
  at?: string;
  /** Says how many were full, where nothing else on the page does. */
  counted?: boolean;
}) {
  const now = useNowDate();
  const semester = councilSemester(detail);
  if (!semester) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={WORDS.semester}
        count={
          counted
            ? WORDS.semesterFull(semester.full, semester.events.length)
            : undefined
        }
      />
      <Group>
        {semester.events.map((event) => {
          const full = event.here >= event.needed;
          return (
            <Row
              key={event.id}
              size="compact"
              title={event.name}
              meta={councilEventDay(event.starts_at, now)}
              track="Open council event"
              href={event.id === at ? undefined : councilEventWebHref(event.id)}
              trailing={
                <span className="fr:flex fr:items-center fr:gap-3 fr:text-label fr:whitespace-nowrap fr:tabular-nums">
                  {councilCount(event)}
                  <StatusSymbol
                    status={full ? "done" : "waiting"}
                    word={full ? WORDS.full : WORDS.short}
                  />
                </span>
              }
            />
          );
        })}
      </Group>
    </section>
  );
}
