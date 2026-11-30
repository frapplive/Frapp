import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Activity } from "./activity-rows";
import {
  READ_RECEIPT_PATH,
  markActivityStale,
  useActivity,
} from "./use-activity";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** The sections `needs_you_count` is summed from. */
const COUNTED_SECTIONS: ReadonlySet<Activity["unavailable"][number]> = new Set([
  "tasks",
  "hours_approvals",
  "polls",
  "cards",
  "coming_up",
  // Due reminders count too (#4957).
  "reminders",
  // And the minutes waiting on the member (#5949).
  "minutes",
]);

/**
 * Activity's count, on the phone's Activity tab and on web's Activity row in
 * the sidebar (#5946): the number of things waiting on the member, or `null`
 * for no chip (the read has not answered, or nothing waits). One rule for
 * both apps, so the two never show different numbers for the same member.
 *
 * It stops at 99+ (`foundations.md` § 9).
 *
 * A section the server could not read is served empty and named in
 * `unavailable`, so the count then leaves it out. The chip says so with a
 * `+` ("2+", "at least 2 waiting on you") instead of stating a total it
 * does not have. With nothing counted there is still no chip: the Activity
 * screen is where a failed section is named.
 */
export function activityCountChip(
  activity: Pick<Activity, "needs_you_count" | "unavailable"> | undefined,
): { label: string; spoken: string } | null {
  const count = activity?.needs_you_count ?? 0;
  if (!activity || count <= 0) return null;
  const partial = activity.unavailable.some((section) =>
    COUNTED_SECTIONS.has(section),
  );
  if (count > 99) {
    return { label: "99+", spoken: "more than 99 waiting on you" };
  }
  return partial
    ? { label: `${count}+`, spoken: `at least ${count} waiting on you` }
    : { label: String(count), spoken: `${count} waiting on you` };
}

/**
 * Activity's count for a badge (web's sidebar row, #5946; the phone's
 * Activity tab, #4610), from a kept copy of the page's read rather than a
 * read of its own: `needs_you_count` sums every section, so a count-only read
 * would cost the server nearly what the page does (#6061).
 *
 * A window focus (or, on the phone, a change of tab) reads the copy again
 * once it is older than `ACTIVITY_KEPT_MS`, or sooner when the member
 * has written anything since: every write the API accepts from this client
 * marks it stale without reading it, so the badge still drops at the next
 * focus after a task finished on the board or a vote in chat. That is watched
 * on the API client, not the query client's mutations, because chat's card
 * actions and slash commands (`@repo/chat-core`) post directly. Read receipts
 * don't count (`READ_RECEIPT_PATH`).
 */
export function useActivityCountChip(options: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  useEffect(() => {
    if (!chapterId) return undefined;
    const marker: Parameters<typeof client.use>[0] = {
      onResponse({ request, response, schemaPath }) {
        if (request.method === "GET" || request.method === "HEAD") return;
        if (!response.ok || READ_RECEIPT_PATH.test(schemaPath)) return;
        markActivityStale(queryClient, chapterId);
      },
    };
    client.use(marker);
    return () => client.eject(marker);
  }, [chapterId, client, queryClient]);
  return activityCountChip(
    useActivity({ enabled: options.enabled, inFront: false }).data,
  );
}
