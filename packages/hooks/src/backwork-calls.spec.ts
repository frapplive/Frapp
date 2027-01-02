import { describe, expect, it, vi } from "vitest";
import { backworkCalls } from "./backwork-calls";
import { createTestQueryClient } from "./test-utils";
import { backworkDraftsKey, type BackworkDraft } from "./use-backwork";
import type { FrappClient } from "./use-frapp-client";

const CHAPTER = "chapter-1";
const IN_CHAPTER = { "x-chapter-id": CHAPTER };
const row = (id: string, title = id) =>
  ({ id, draft_fields: { title } }) as BackworkDraft;

function setUp(answers: Record<string, unknown> = {}) {
  const send = (method: string) =>
    vi.fn<(path: string, init: { headers: unknown }) => Promise<unknown>>(
      async (path) => {
        const data = answers[`${method} ${path}`];
        return data instanceof Response
          ? { response: data, error: {} }
          : { response: new Response(null, { status: 200 }), data };
      },
    );
  const client = {
    GET: send("GET"),
    POST: send("POST"),
    PATCH: send("PATCH"),
    DELETE: send("DELETE"),
  };
  const queryClient = createTestQueryClient();
  // What web's client does with a write that failed for a moment.
  queryClient.setDefaultOptions({ mutations: { retry: 1, retryDelay: 0 } });
  const key = backworkDraftsKey(CHAPTER);
  queryClient.setQueryData(key, [row("a"), row("b")]);
  return {
    client,
    calls: backworkCalls({
      client: client as unknown as FrappClient,
      queryClient,
      chapterId: CHAPTER,
    }),
    list: () => queryClient.getQueryData(key),
    names: () =>
      queryClient
        .getMutationCache()
        .getAll()
        .map(({ options }) => options.mutationKey),
  };
}

it("stays in the chapter the upload began in", async () => {
  const { calls, client } = setUp({
    "POST /v1/backwork/upload-urls": {
      tickets: [{ upload_url: "https://s.test", storage_path: "p" }],
    },
    "POST /v1/backwork/batch": { results: [] },
    "POST /v1/backwork/sort": { status: "ok", files: [] },
    "POST /v1/backwork/find-names": { status: "ok", pages: [] },
    "POST /v1/backwork/drafts/{id}/check": row("a"),
    "POST /v1/backwork/drafts/delete": { deleted_ids: ["a"] },
    "PATCH /v1/backwork/drafts/each": [],
    "GET /v1/backwork/drafts": [],
  });
  await expect(
    calls.links([{ filename: "a.pdf", content_type: "application/pdf" }]),
  ).resolves.toEqual([{ signedUrl: "https://s.test", storagePath: "p" }]);
  await calls.save([]);
  await calls.sort({ files: [] });
  await calls.findNames([]);
  await calls.edit([]);
  await calls.check("a");
  await calls.remove(["a"]);
  await calls.drafts();
  const sent = Object.values(client).flatMap(({ mock }) => mock.calls);
  expect(sent).toHaveLength(8);
  for (const [, { headers }] of sent) expect(headers).toEqual(IN_CHAPTER);
});

it("keeps the list of drafts as the server answers", async () => {
  const { calls, list, names } = setUp({
    "PATCH /v1/backwork/drafts/each": [row("a", "Exam 1")],
    "POST /v1/backwork/drafts/{id}/check": row("b", "Checked"),
    "POST /v1/backwork/drafts/delete": { deleted_ids: ["a"] },
  });
  await calls.edit([{ id: "a", fields: { title: "Exam 1" } }]);
  await calls.check("b");
  expect(list()).toEqual([row("a", "Exam 1"), row("b", "Checked")]);
  await calls.remove(["a"]);
  expect(list()).toEqual([row("b", "Checked")]);
  expect(names()).toEqual([
    ["backwork", "edit-backwork-drafts"],
    ["backwork", "check-backwork-draft"],
    ["backwork", "delete-backwork-drafts"],
  ]);
});

describe("a call that failed", () => {
  const down = () => new Response(null, { status: 503 });

  it("is sent once when a second would save twice or pay twice", async () => {
    const { calls, client } = setUp({
      "POST /v1/backwork/batch": down(),
      "POST /v1/backwork/sort": down(),
      "POST /v1/backwork/find-names": down(),
    });
    await expect(calls.save([])).rejects.toMatchObject({
      statusCode: 503,
    });
    await expect(calls.sort({ files: [] })).rejects.toBeDefined();
    await expect(calls.findNames([])).rejects.toBeDefined();
    expect(client.POST).toHaveBeenCalledTimes(3);
  });

  it("is otherwise sent again as any write is", async () => {
    const { calls, client } = setUp({
      "PATCH /v1/backwork/drafts/each": down(),
    });
    await expect(calls.edit([])).rejects.toBeDefined();
    expect(client.PATCH).toHaveBeenCalledTimes(2);
  });
});
