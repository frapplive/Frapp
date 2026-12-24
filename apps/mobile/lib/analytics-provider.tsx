import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useGlobalSearchParams, usePathname } from "expo-router";
import {
  useFrappClient,
  useActiveChapterId,
  useCurrentChapter,
} from "@repo/hooks";
import { useRecorder } from "@repo/hooks/use-recorder";
import {
  isChapterAnalyticsOptedOut,
  type AnalyticsProperties,
} from "@repo/validation";
import {
  applyAnalyticsOptOut,
  createRouteViewRecorder,
  namedAnalyticsEventBody,
} from "@repo/observability/identified-posthog";
import {
  openedLinksWaiting,
  settleOpenedLinks,
  subscribeOpenedLinks,
} from "./links/link-opened";
import { isFirebaseTestLab } from "./test-lab";

/**
 * Expo `track` for named product events. Posts `POST /v1/analytics/events`
 * only — PostHog RN does not capture those names. Without an active chapter
 * `track` is a no-op, because it reads the opt-out from that chapter. What
 * someone with no chapter does on the way to one is recorded by
 * `useStartFunnel`, where the server applies the opt-out instead.
 *
 * Opt-out is read from `useCurrentChapter()` (`GET /v1/chapters/current`),
 * not `useOrgConfig`. Fire-and-forget: a failed post never surfaces in UI.
 *
 * **Opted out until that read answers** (`isChapterAnalyticsOptedOut`, as web
 * does; #3101). While it is pending, after it fails with nothing cached, or
 * with no active chapter, the PostHog SDK stays opted out and `track` posts
 * nothing: nothing on the server stands behind what the SDK sends directly
 * (`$identify`, the `sentry-error-correlated` marker, route views, app
 * lifecycle events). Once a payload has
 * loaded, only an explicit `true` opts out (`spec/behavior/data-retention.md`
 * #analytics-events-pseudonymous).
 *
 * Each visit to a route is recorded once as a `$screen` named by its route
 * template (#3382), from the same gate, so an opted-out chapter sends none.
 * App lifecycle events are gated in `before_send` (`lib/posthog/config.ts`).
 *
 * A Firebase Test Lab device (Google Play's pre-launch robot) posts nothing,
 * as it builds no PostHog client (`lib/posthog/client.ts`, #6384).
 */
type TrackFn = (name: string, properties?: AnalyticsProperties) => void;

/** @internal Context value is `track`. Not a product API. */
export const AnalyticsContext = createContext<TrackFn | null>(null);

export function AnalyticsProvider({ children }: { children: React.ReactNode }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const chapterQuery = useCurrentChapter();
  const optedOut = isChapterAnalyticsOptedOut(chapterQuery.data);
  // Our own records wait on the phone, so they need no answer to begin.
  useRecorder(chapterQuery.data?.analytics_opt_out === true);

  useEffect(() => {
    applyAnalyticsOptOut(optedOut);
  }, [optedOut]);

  // One `$screen` per visit, as its route template (#3382). Declared after the
  // opt-out effect so the gate the recorder checks is already current when
  // this runs, and keyed on `optedOut` so the route the member is on is
  // recorded once the chapter read opts in. The recorder keeps the visit, so a
  // gate that flips while the member stays put (a chapter switch reloads the
  // chapter read) records nothing more. expo-router's pathname drops params and
  // groups, so Chat home is `/` and a thread is `/chat-thread`. The params
  // only tell visits apart (a notification pushing another thread onto
  // `/chat-thread` is a new one); they are never sent.
  const pathname = usePathname();
  const visitKey = `${pathname} ${JSON.stringify(useGlobalSearchParams())}`;
  const [recordRouteView] = useState(createRouteViewRecorder);
  useEffect(() => {
    recordRouteView(pathname, visitKey);
  }, [optedOut, pathname, visitKey, recordRouteView]);

  // Web links that opened the app (#6050), read before this chapter's answer
  // was in. After the opt-out effect too, for the same reason.
  const openedLinks = useSyncExternalStore(
    subscribeOpenedLinks,
    openedLinksWaiting,
    openedLinksWaiting,
  );
  const answered = chapterQuery.data != null;
  useEffect(() => {
    if (answered) settleOpenedLinks(optedOut);
  }, [answered, optedOut, openedLinks]);

  const track = useCallback<TrackFn>(
    (name, properties) => {
      if (optedOut || isFirebaseTestLab()) return;
      const body = namedAnalyticsEventBody({
        name,
        app: "mobile",
        chapterId,
        properties,
        requireChapter: true,
      });
      if (!body) return;
      void client
        .POST("/v1/analytics/events", { body })
        .catch(() => undefined);
    },
    [chapterId, client, optedOut],
  );

  const value = useMemo(() => track, [track]);
  return (
    <AnalyticsContext.Provider value={value}>
      {children}
    </AnalyticsContext.Provider>
  );
}
