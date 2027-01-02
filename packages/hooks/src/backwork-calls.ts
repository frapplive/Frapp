import { throwUnlessOk, type components } from "@repo/api-sdk";
import type { MutationOptions, QueryClient } from "@tanstack/react-query";
import type { BackworkCalls } from "./backwork-batch";
import { backworkDraftsKey, type BackworkDraft } from "./use-backwork";
import type { FrappClient } from "./use-frapp-client";

type Body<Name extends keyof components["schemas"]> =
  components["schemas"][Name];

/**
 * The API as an upload calls it (`BackworkBatch`), for the chapter the upload
 * began in however the member moves while it runs. Each call is a mutation of
 * its own, so a failure is recorded as every other write's is, and none of
 * them is a component's, so leaving the page stops nothing.
 */
export function backworkCalls({
  client,
  queryClient,
  chapterId,
}: {
  client: FrappClient;
  queryClient: QueryClient;
  chapterId: string;
}): BackworkCalls {
  const headers = { "x-chapter-id": chapterId };
  const draftsKey = backworkDraftsKey(chapterId);

  const call =
    <In, Out>(
      name: string,
      mutationFn: (input: In) => Promise<Out>,
      options: Pick<MutationOptions<Out, unknown, In>, "retry"> = {},
    ) =>
    (input: In): Promise<Out> =>
      queryClient
        .getMutationCache()
        .build<Out, unknown, In, unknown>(
          queryClient,
          queryClient.defaultMutationOptions({
            mutationKey: ["backwork", name],
            mutationFn,
            ...options,
          }),
        )
        .execute(input);

  /** Answered rows go in the list at once, over any read already out. */
  const keep = async (
    change: (drafts: BackworkDraft[]) => BackworkDraft[],
  ): Promise<void> => {
    await queryClient.cancelQueries({ queryKey: draftsKey });
    queryClient.setQueryData<BackworkDraft[]>(
      draftsKey,
      (drafts) => drafts && change(drafts),
    );
  };
  const keepRows = (rows: BackworkDraft[]) => {
    const byId = new Map(rows.map((row) => [row.id, row]));
    return keep((drafts) => drafts.map((row) => byId.get(row.id) ?? row));
  };

  const check = call(
    "check-backwork-draft",
    async ({
      id,
      body,
    }: {
      id: string;
      body: Body<"CheckBackworkDraftDto">;
    }) => {
      const result = await client.POST("/v1/backwork/drafts/{id}/check", {
        params: { path: { id } },
        body,
        headers,
      });
      throwUnlessOk(result);
      await keepRows([result.data as unknown as BackworkDraft]);
    },
  );

  // A lost answer to a save, or to a paid read, is the upload's to settle: a
  // second try would save a file twice or pay for it twice.
  const once = { retry: false } as const;

  return {
    links: call(
      "request-backwork-upload-urls",
      async (files: Body<"RequestBackworkUploadUrlsDto">["files"]) => {
        const result = await client.POST("/v1/backwork/upload-urls", {
          body: { files },
          headers,
        });
        throwUnlessOk(result);
        return result.data!.tickets.map(({ upload_url, storage_path }) => ({
          signedUrl: upload_url,
          storagePath: storage_path,
        }));
      },
    ),
    save: call(
      "save-backwork-files",
      async (files: Body<"ConfirmBackworkUploadDto">[]) => {
        const result = await client.POST("/v1/backwork/batch", {
          body: { files },
          headers,
        });
        throwUnlessOk(result);
        return result.data!.results as unknown as Awaited<
          ReturnType<BackworkCalls["save"]>
        >;
      },
      once,
    ) as BackworkCalls["save"],
    sort: call(
      "sort-backwork-files",
      async (body: Body<"SortBackworkFilesDto">) => {
        const result = await client.POST("/v1/backwork/sort", {
          body,
          headers,
        });
        throwUnlessOk(result);
        return result.data!;
      },
      once,
    ),
    findNames: call(
      "find-backwork-names",
      async (pages: Body<"BackworkNamesPageDto">[]) => {
        const result = await client.POST("/v1/backwork/find-names", {
          body: { pages },
          headers,
        });
        throwUnlessOk(result);
        return result.data!;
      },
      once,
    ),
    edit: call(
      "edit-backwork-drafts",
      async (drafts: Body<"EditBackworkDraftDto">[]) => {
        const result = await client.PATCH("/v1/backwork/drafts/each", {
          body: { drafts },
          headers,
        });
        throwUnlessOk(result);
        await keepRows((result.data ?? []) as unknown as BackworkDraft[]);
      },
    ),
    check: (id, replacement) =>
      check({ id, body: replacement ?? { pages_checked: true } }),
    remove: call("delete-backwork-drafts", async (ids: string[]) => {
      const result = await client.POST("/v1/backwork/drafts/delete", {
        body: { ids },
        headers,
      });
      throwUnlessOk(result);
      // One the server left out wasn't a draft any more.
      await keep((drafts) => drafts.filter((row) => !ids.includes(row.id)));
    }),
    drafts: async () => {
      const result = await client.GET("/v1/backwork/drafts", { headers });
      throwUnlessOk(result);
      return (result.data ?? []) as unknown as BackworkDraft[];
    },
  };
}
