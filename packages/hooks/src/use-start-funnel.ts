"use client";

import { useCallback, useEffect, useRef } from "react";
import { codeOf, statusOf } from "@repo/api-sdk";
import { namedAnalyticsEventBody } from "@repo/observability/identified-posthog";
import {
  startFailureReason,
  startFunnelEventName,
  startFunnelProperties,
  type ClientAnalyticsApp,
  type StartFailureReason,
  type StartFunnelStep,
  type StartFunnelStepInput,
} from "@repo/validation";
import { useFrappClientIfAny } from "./use-frapp-client";

/**
 * Records one moment of the start funnel and answers whether it was sent.
 * Never throws.
 */
export type RecordStartStep = (input: StartFunnelStepInput) => boolean;

/**
 * The start funnel (#8874; `start-funnel.ts` in `@repo/validation`), shared
 * by web and the phone so both record the same moments the same way.
 *
 * It posts to `POST /v1/analytics/events` with no chapter, unlike each app's
 * `track`, which waits for a chapter to answer that it allows analytics: a
 * person here usually has no chapter to ask. The API applies the opt-out
 * instead (`trackFromClient`).
 *
 * `enabled` is only for someone signed in, since nothing is recorded before
 * sign-in, and never on a Firebase Test Lab device. While it is false
 * nothing is sent.
 *
 * Fire-and-forget: a lost event never reaches the screen, and a screen drawn
 * without the client records nothing rather than failing. Sent with
 * `keepalive`, because the web's ways in leave the page. An event taken
 * while offline is lost, so `reason: offline` is rare in the data.
 */
export function useStartFunnel({
  app,
  enabled,
}: {
  app: ClientAnalyticsApp;
  enabled: boolean;
}): RecordStartStep {
  const client = useFrappClientIfAny();
  return useCallback<RecordStartStep>(
    (input) => {
      if (!enabled || !client) return false;
      const body = namedAnalyticsEventBody({
        name: startFunnelEventName(input.step),
        app,
        properties: startFunnelProperties(input),
      });
      if (!body) return false;
      void client
        .POST("/v1/analytics/events", { body, keepalive: true })
        .catch(() => undefined);
      return true;
    },
    [app, client, enabled],
  );
}

/**
 * Records `reached` once for each arrival at a step. A re-render or a
 * refetch sends nothing more; going on to another step and back is a new
 * arrival, and so is mounting again.
 *
 * `at` is null while the step isn't known yet (its reads are out), which
 * neither counts nor ends an arrival. `inFront` is for the phone, where a
 * screen stays mounted under the one opened over it: false ends the
 * arrival, so coming back counts again.
 */
export function useStartStepReached(
  record: RecordStartStep,
  at: Pick<StartFunnelStepInput, "step" | "has_chapter"> | null,
  inFront = true,
): void {
  const arrivedAt = useRef<StartFunnelStep | null>(null);
  const step = at?.step;
  const hasChapter = at?.has_chapter;
  useEffect(() => {
    if (!inFront) {
      arrivedAt.current = null;
      return;
    }
    if (!step || arrivedAt.current === step) return;
    // Not sent is not arrived: signed in is known a moment after the screen.
    if (record({ step, outcome: "reached", has_chapter: hasChapter })) {
      arrivedAt.current = step;
    }
  }, [hasChapter, inFront, record, step]);
}

/**
 * Records `failed` once for each error a step's read ends in. `error` is the
 * query's own while it is failing, else null: react-query keeps one error
 * until the next failure, so a re-render sends nothing more.
 */
export function useStartStepFailed(
  record: RecordStartStep,
  step: StartFunnelStep,
  error: unknown,
  offline: boolean,
): void {
  const recorded = useRef<unknown>(null);
  useEffect(() => {
    if (!error || recorded.current === error) return;
    const reason = startFailureOf(error, offline);
    if (record({ step, outcome: "failed", reason })) recorded.current = error;
  }, [error, offline, record, step]);
}

/** Why a call failed, as the start funnel says it: never its error text. */
export function startFailureOf(
  error: unknown,
  offline: boolean,
): StartFailureReason {
  return startFailureReason({
    status: statusOf(error),
    code: codeOf(error),
    offline,
  });
}
