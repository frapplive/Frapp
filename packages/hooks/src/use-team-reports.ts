"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { throwUnlessOk } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk/types";
import type { SharedStopLength } from "@repo/validation";
import { useFrappClient } from "./use-frapp-client";

/**
 * The page where Frapp's team handles what is reported between chapters
 * (`spec/behavior/chat/between-chapters.md` § Blocking and reporting). Every
 * route answers 403 `frapp.team_only` to anyone else, which the page draws as
 * not there. It belongs to no chapter, so neither do its keys.
 */

export type TeamReport = components["schemas"]["TeamReportDto"];
type TeamReportView = "open" | "closed";

const TEAM_REPORT_LISTS_KEY = ["team-reports", "list"] as const;

/** Reports one page at a time, newest first. */
export function useTeamReports(view: TeamReportView) {
  const client = useFrappClient();
  return useInfiniteQuery({
    queryKey: [...TEAM_REPORT_LISTS_KEY, view],
    queryFn: async ({ pageParam, signal }) => {
      const result = await client.GET("/v1/team/reports", {
        signal,
        params: {
          query: { view, ...(pageParam ? { before: pageParam } : {}) },
        },
      });
      throwUnlessOk(result);
      if (!result.data) throw new Error("No reports returned");
      return result.data;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next,
  });
}

/**
 * What a reported message had attached, asked for by whoever is reading the
 * report: each answer signs new links, good for longer than this is kept
 * fresh. A closed report's are let go, and its read refused.
 */
export function useTeamReportFiles(reportId: string, enabled: boolean) {
  const client = useFrappClient();
  return useQuery({
    queryKey: ["team-reports", "files", reportId],
    queryFn: async ({ signal }) => {
      const result = await client.GET("/v1/team/reports/{id}/attachments", {
        signal,
        params: { path: { id: reportId } },
      });
      throwUnlessOk(result);
      return result.data ?? [];
    },
    staleTime: 10 * 60_000,
    enabled,
  });
}

/**
 * One action on a report. Sent once, since a second try at one that went
 * through is refused as already done. Either way the lists are read again: a
 * refusal is most often a teammate who got there first.
 */
function useReportAction<Input>(
  name: string,
  send: (
    client: ReturnType<typeof useFrappClient>,
    input: Input,
  ) => Promise<Parameters<typeof throwUnlessOk>[0]>,
) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["team-reports", name],
    mutationFn: async (input: Input) => {
      throwUnlessOk(await send(client, input));
    },
    retry: false,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: TEAM_REPORT_LISTS_KEY }),
  });
}

/** Close a report and leave its message. */
export function useCloseTeamReport() {
  return useReportAction("close", (client, id: string) =>
    client.POST("/v1/team/reports/{id}/close", { params: { path: { id } } }),
  );
}

/** Remove the message, which closes the report. */
export function useRemoveTeamReportMessage() {
  return useReportAction("remove-message", (client, id: string) =>
    client.POST("/v1/team/reports/{id}/remove-message", {
      params: { path: { id } },
    }),
  );
}

/** Stop who wrote it from writing to other chapters. */
export function useStopReportedPerson() {
  return useReportAction(
    "stop",
    (client, { id, length }: { id: string; length: SharedStopLength }) =>
      client.PUT("/v1/team/reports/{id}/stop", {
        params: { path: { id } },
        body: { for: length },
      }),
  );
}

/** Let them write to other chapters again. */
export function useLiftReportedPersonStop() {
  return useReportAction("lift-stop", (client, id: string) =>
    client.DELETE("/v1/team/reports/{id}/stop", { params: { path: { id } } }),
  );
}
