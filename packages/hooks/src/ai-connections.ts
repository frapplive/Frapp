/**
 * A member's own AI app, connected to Frapp (#8039, #9371;
 * `spec/behavior/ai.md` § Connected AI apps): what the connect page reads and
 * how it answers, and which apps the member has connected. A subpath export
 * (`@repo/hooks/ai-connections`).
 */

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { statusOf, type components } from "@repo/api-sdk";
import {
  can,
  claudeAddUrl,
  isModuleEnabled,
  type AiApp,
} from "@repo/validation";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { canTryAgain } from "./error-copy";
import { useServesChapterFeatures } from "./tenant-kind";
import { useCurrentChapter } from "./use-chapters";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { useMyPermissions } from "./use-user";

const aiConnectionKeys = createChapterQueryKeys("ai-connections");

type ConnectedAiApps = components["schemas"]["ConnectedAiAppsDto"];

/** The read useConnectedAiApps makes, for a screen that loads it ahead (#7605). */
export const connectedAiAppsQuery = (client: FrappClient, chapterId: string) =>
  queryOptions({
    queryKey: aiConnectionKeys.list(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/ai-connections", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    // Connecting happens in the app's own pages, so coming back reads again.
    staleTime: 0,
  });

/**
 * The AI apps the member has connected in the open chapter, asked only where
 * their roles let them connect one. `allowed` is whether they do.
 */
function useConnectedAiApps() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const serves = useServesChapterFeatures();
  const mine = useMyPermissions();
  const allowed = serves && can("ai:connect", mine.data?.permissions ?? []);
  const apps = useQuery({
    ...connectedAiAppsQuery(client, chapterId ?? ""),
    enabled: allowed && !!chapterId,
    refetchOnWindowFocus: "always",
  });
  return { allowed, known: mine.data !== undefined, mine, apps };
}

/** The member's Claude and the open chapter: its row, and its own page. */
export function useClaudeLink() {
  const { allowed, known, mine, apps } = useConnectedAiApps();
  const connected = apps.data?.apps.some(({ app }) => app === "claude");
  return {
    allowed,
    /** Their roles are read, so a false `allowed` is an answer. */
    known,
    /** What the page is waiting for: their roles, then their apps. */
    read: known ? apps : mine,
    apps,
    /** `undefined` until it is known. */
    connected,
    /** Where Connect goes, once the server has said what to connect to. */
    addUrl: apps.data ? claudeAddUrl(apps.data.address) : undefined,
  };
}

/** Stop an app reading the open chapter. */
export function useDisconnectAiApp() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["ai-connections", "disconnect"],
    mutationFn: async (app: AiApp) => {
      const { error } = await client.DELETE("/v1/ai-connections/{app}", {
        params: { path: { app } },
      });
      if (error) throw error;
    },
    onSuccess: (_, app) => {
      if (!chapterId) return;
      queryClient.setQueryData<ConnectedAiApps>(
        aiConnectionKeys.list(chapterId),
        (had) =>
          had && { ...had, apps: had.apps.filter((one) => one.app !== app) },
      );
    },
    onSettled: () => {
      if (!chapterId) return;
      return queryClient.invalidateQueries({
        queryKey: aiConnectionKeys.lists(chapterId),
      });
    },
  });
}

/** What Settings › Linked apps › Claude says. */
export const CLAUDE_WORDS = {
  name: "Claude",
  ask: "Ask Claude",
  open: "Open Claude",
  loadFailed: "Couldn't load your Claude connection",
  disconnectFailed: "Couldn't disconnect Claude",
  openFailed: "Couldn't open Claude",
  asking: { title: "Disconnect Claude?", line: "It stops reading Frapp." },
} as const;

/** What it can be asked, before and after it is connected. */
const CLAUDE_QUESTIONS: readonly {
  words: string;
  module?: string;
  permission?: string;
}[] = [
  { words: "What's on my plate this week?" },
  {
    words: "What's past due in the chapter?",
    module: "tasks",
    permission: "tasks:manage",
  },
  { words: "What did we decide last meeting?", module: "meetings" },
];

/** What a member who hasn't connected it is shown it can do. */
export const CLAUDE_SAMPLE = {
  question: CLAUDE_QUESTIONS[0]!.words,
  answer: [
    { day: "Today", what: "Send the room request", when: "9:00 PM" },
    { day: "Wednesday", what: "Exec meeting", when: "7:00 PM" },
    { day: "Friday", what: "Collect formal deposits", when: "Due" },
  ],
} as const;

/** The questions this member can get an answer to, in the open chapter. */
export function useClaudeQuestions(): string[] {
  const permissions = useMyPermissions().data?.permissions ?? [];
  const chapter = useCurrentChapter().data as
    { enabled_modules?: Record<string, boolean> | null } | undefined;
  return CLAUDE_QUESTIONS.filter(
    ({ module, permission }) =>
      (!module || isModuleEnabled(chapter?.enabled_modules, module)) &&
      (!permission || can(permission, permissions)),
  ).map(({ words }) => words);
}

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

/** Let another account answer it: the first to open one is tied to it. */
export function useReleaseConnect(requestId: string | null) {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["ai-connections", "release"],
    mutationFn: async () => {
      const { error } = await client.POST(
        "/v1/ai-connections/requests/{requestId}/release",
        { params: { path: { requestId: requestId ?? "" } } },
      );
      if (error) throw error;
    },
  });
}

/**
 * Yes, for one of the member's chapters, or no. Either way it answers with
 * where the member goes next, which is back in the app.
 */
export function useAnswerConnect(requestId: string | null) {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["ai-connections", "answer"],
    mutationFn: async (
      answer: { chapterId: string; agrees: boolean } | "no",
    ) => {
      const params = { path: { requestId: requestId ?? "" } };
      const { data, error } =
        answer === "no"
          ? await client.POST(
              "/v1/ai-connections/requests/{requestId}/decline",
              { params },
            )
          : await client.POST(
              "/v1/ai-connections/requests/{requestId}/approve",
              {
                params,
                body: {
                  chapter_id: answer.chapterId,
                  // Only under the page's line saying so (`terms_due`).
                  ...(answer.agrees ? { accept_terms_privacy: true } : {}),
                },
              },
            );
      if (error) throw error;
      return data!.redirect_url;
    },
  });
}
