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
 * Which of `chapters` has the event, asked one at a time in the order given,
 * or null when none does (#4767).
 *
 * A check-in link names its event and nothing else, so a member of two
 * chapters who scans the other chapter's code reads the event in the active
 * one and gets a 404. Each read here names its chapter in `x-chapter-id`,
 * which the client keeps instead of the active chapter's, and the API serves
 * to a member of it (ADR-27). A 404 or 403 from one chapter moves on to the
 * next; any other failure is thrown, so the query reports it rather than
 * saying the event is nowhere.
 */
export async function findEventChapter(
  client: FrappClient,
  eventId: string,
  chapters: readonly EventChapter[],
  signal?: AbortSignal,
): Promise<EventChapter | null> {
  for (const chapter of chapters) {
    const { error } = await client.GET("/v1/events/{id}", {
      signal,
      params: { path: { id: eventId } },
      headers: { "x-chapter-id": chapter.id },
    });
    if (!error) return chapter;
    const status = statusOf(error);
    if (status !== 404 && status !== 403) throw error;
  }
  return null;
}

/**
 * The member's other chapter that has `eventId`, once the event's read in the
 * active chapter came back 404 (`enabled`). Null while there is nothing to
 * ask (one chapter, or the read hasn't failed that way), and when no other
 * chapter has it either.
 */
export function useEventInOtherChapter(eventId: string, enabled: boolean) {
  const client = useFrappClient();
  const activeChapterId = useActiveChapterId();
  const chaptersQuery = useListChapters({ enabled });
  const others: EventChapter[] = (chaptersQuery.data ?? [])
    .filter((membership) => membership.chapter.id !== activeChapterId)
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
