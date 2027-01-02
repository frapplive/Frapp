"use client";

import { useMemberDisplayNames } from "@repo/hooks";
import type { MinutesPeople as People } from "@repo/hooks/event-minutes";
import { minutesPeopleSections } from "@repo/hooks/minutes-page";
import {
  MINUTES_PAGE_COPY,
  MINUTES_PEOPLE_SHOWN,
  MINUTES_PERSON_STATUS,
} from "@repo/validation";
import { CutSection } from "../minutes/cut-section";
import { Face } from "@repo/ui/web/face";
import { Group } from "@repo/ui/web/group";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { PersonRow } from "./person-press";

/**
 * Who came to a meeting, as its minutes have it: Didn't come, then Came,
 * each marked the way they were. Whoever takes attendance marks it instead
 * (`take-attendance.tsx`), so never reads this. The phone's `MinutesPeople`
 * (`apps/mobile/frapp/events/minutes-people.tsx`).
 */
export function MinutesPeople({ people }: { people: People }) {
  const { avatarTintFor } = useMemberDisplayNames();
  return (
    <>
      {people.missed.length + people.came.length === 0 ? (
        <EmptyLine line={MINUTES_PAGE_COPY.people.nobody} />
      ) : null}
      {minutesPeopleSections(people).map(({ key, title, rows }) =>
        rows.length > 0 ? (
          <CutSection
            key={key}
            title={title}
            count={rows.length}
            rows={rows}
            shown={MINUTES_PEOPLE_SHOWN}
          >
            {(shown) => (
              <Group>
                {shown.map(({ userId, name, avatarUrl, status }) => (
                  <PersonRow
                    key={userId}
                    userId={userId}
                    lead={
                      <Face
                        name={name}
                        src={avatarUrl}
                        tint={avatarTintFor(userId)}
                      />
                    }
                    title={name}
                    trailing={
                      <StatusSymbol {...MINUTES_PERSON_STATUS[status]} />
                    }
                  />
                ))}
              </Group>
            )}
          </CutSection>
        ) : null,
      )}
    </>
  );
}
