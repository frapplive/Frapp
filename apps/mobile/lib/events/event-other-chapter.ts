import { useQuery } from "@tanstack/react-query";
import { statusOf, type createFrappClient } from "@repo/api-sdk";
import {
  useActiveChapterId,
  useFrappClient,
  useListChapters,
} from "@repo/hooks";

type FrappClient = ReturnType<typeof createFrappClient>;

/** Another of the member's chapters that has the event. */
export interface EventChapter {
  id: string;
  name: string;
}

/**
 * Which of `chapters` has the event, or null when none does (#4767). All are
 * asked at once, and the first in the order given that has it wins.
 *
 * A check-in link names its event and nothing else, so a member of two
 * chapters who scans the other chapter's code reads the event in the active
 * one and gets a 404. Each read here names its chapter in `x-chapter-id`,
 * which the client keeps instead of the active chapter's, and the API serves
 * to a member of it (ADR-27). A 404 or 403 from a chapter means it isn't
 * there; any other failure is thrown when no chapter has it, so the query
 * reports it rather than saying the event is nowhere.
 */
export async function findEventChapter(
  client: FrappClient,
  eventId: string,
  chapters: readonly EventChapter[],
  signal?: AbortSignal,
): Promise<EventChapter | null> {
  const answers = await Promise.all(
    chapters.map(async (chapter) => {
      const { error } = await client.GET("/v1/events/{id}", {
        signal,
        params: { path: { id: eventId } },
        headers: { "x-chapter-id": chapter.id },
      });
      return { chapter, error };
    }),
  );
  const found = answers.find((answer) => !answer.error);
  if (found) return found.chapter;
  const failed = answers.find((answer) => {
    const status = statusOf(answer.error);
    return status !== 404 && status !== 403;
  });
  if (failed) throw failed.error;
  return null;
}

/**
 * The member's other chapter that has `eventId`, once the event's read in the
 * active tenant came back 404 or 403 (`enabled`). Null while there is nothing to
 * ask (one chapter, or the read hasn't failed that way), and when no other
 * chapter has it either.
 */
export function useEventInOtherChapter(eventId: string, enabled: boolean) {
  const client = useFrappClient();
  const activeChapterId = useActiveChapterId();
  const chaptersQuery = useListChapters({ enabled });
  const others: EventChapter[] = (chaptersQuery.data ?? [])
    // Events are a chapter's: a council never has one (#5933).
    .filter(
      (membership) =>
        membership.chapter.id !== activeChapterId &&
        (membership.kind ?? membership.chapter.kind) !== "council",
    )
    .map((membership) => ({
      id: membership.chapter.id,
      name: membership.chapter.name,
    }));
  const lookup = useQuery({
    queryKey: [
      "events",
      "other-chapter",
      activeChapterId,
      eventId,
      others.map((chapter) => chapter.id).join(","),
    ],
    queryFn: ({ signal }) => findEventChapter(client, eventId, others, signal),
    enabled: enabled && !!eventId && others.length > 0,
    staleTime: 30_000,
  });
  return {
    chapter: lookup.data ?? null,
    /** Still finding out: the membership list or a chapter's read is out. */
    pending:
      enabled &&
      (chaptersQuery.isPending || (others.length > 0 && lookup.isPending)),
    /** The search itself failed, so "not in any chapter" isn't known. */
    failed: enabled && (chaptersQuery.isError || lookup.isError),
    retry: () => {
      if (chaptersQuery.isError) void chaptersQuery.refetch();
      else void lookup.refetch();
    },
    retrying: chaptersQuery.isFetching || lookup.isFetching,
  };
}
