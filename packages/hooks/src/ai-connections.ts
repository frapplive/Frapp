/**
 * An AI app of the member's own asking to connect to Frapp (#8039;
 * `spec/behavior/ai.md` § Connected AI apps): what the connect page reads and
 * how it answers. A subpath export (`@repo/hooks/ai-connections`).
 */

import { queryOptions, useMutation, useQuery } from "@tanstack/react-query";
import { statusOf } from "@repo/api-sdk";
import { canTryAgain } from "./error-copy";
import { useFrappClient, type FrappClient } from "./use-frapp-client";

const connectRequestQuery = (client: FrappClient, requestId: string) =>
  queryOptions({
    queryKey: ["ai-connections", "request", requestId],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/ai-connections/requests/{requestId}",
        { params: { path: { requestId } }, signal },
      );
      if (error) throw error;
      return data;
    },
    // One question, asked once: it is over when it is answered.
    staleTime: Infinity,
    gcTime: 0,
    retry: (count, error) => count < 2 && canTryAgain(error),
  });

/** Which app is asking, and whether this member may connect it. */
export function useConnectRequest(
  requestId: string | null,
  { enabled }: { enabled: boolean },
) {
  const client = useFrappClient();
  return useQuery({
    ...connectRequestQuery(client, requestId ?? ""),
    enabled: enabled && requestId !== null,
  });
}

/** It expired, or was answered in another tab. */
export const connectRequestIsOver = (error: unknown): boolean =>
  statusOf(error) === 410;

/**
 * Yes, for one of the member's chapters, or no. Either way it answers with
 * where the member goes next, which is back in the app.
 */
export function useAnswerConnect(requestId: string | null) {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["ai-connections", "answer"],
    mutationFn: async (answer: { chapterId: string } | "no") => {
      const params = { path: { requestId: requestId ?? "" } };
      const { data, error } =
        answer === "no"
          ? await client.POST(
              "/v1/ai-connections/requests/{requestId}/decline",
              { params },
            )
          : await client.POST(
              "/v1/ai-connections/requests/{requestId}/approve",
              { params, body: { chapter_id: answer.chapterId } },
            );
      if (error) throw error;
      return data!.redirect_url;
    },
  });
}
