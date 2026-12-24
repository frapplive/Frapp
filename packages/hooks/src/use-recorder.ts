"use client";

import { useLayoutEffect } from "react";
import { getRecorder } from "@repo/observability/identified-posthog";
import { useClientScopeIfAny, useFrappClient } from "./use-frapp-client";

/**
 * Tells the app's recorder who is signed in, in which chapter, and how to send
 * as them. Mount it once, inside the client's provider. A layout effect, so
 * what a screen records as it first draws has them. `optedOut` only once the
 * chapter's own answer said so: until then rows are kept, and the API holds
 * them to the setting again.
 */
export function useRecorder(optedOut: boolean): void {
  const client = useFrappClient();
  const { userId, chapterId } = useClientScopeIfAny();
  useLayoutEffect(() => {
    getRecorder()?.connect({
      account: userId,
      chapter: chapterId,
      optedOut,
      post: async (body) =>
        (await client.POST("/v1/rows", { body })).response.status,
    });
  }, [client, userId, chapterId, optedOut]);
}
