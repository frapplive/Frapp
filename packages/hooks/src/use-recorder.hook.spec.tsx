import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import {
  createRecorder,
  recordCall,
  setRecorder,
} from "@repo/observability/identified-posthog";
import { onErrorCard, useErrorCardRecord } from "./error-card-record";
import { chatPickLinks } from "./pick-upload-links";
import { recordUpload, recordUploadFailure } from "./upload-record";
import { FrappClientProvider, type FrappClient } from "./use-frapp-client";
import { useRecorder } from "./use-recorder";
import { useDeleteAccount } from "./use-user";

const ME = "0c000000-0000-4000-8000-000000000001";

/** A recorder with an API that answers 204, and the rows it was sent. */
function recorded() {
  const kept = new Map<string, string>();
  let ids = 0;
  const recorder = createRecorder({
    store: {
      getAllKeys: () => [...kept.keys()],
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => kept.set(key, value),
      removeItem: (key) => kept.delete(key),
    },
    // A visit's name is the start of one.
    newId: () =>
      `${String(++ids).padStart(8, "0")}-0000-4000-8000-000000000000`,
    onBroken: (error) => {
      throw error;
    },
  });
  setRecorder(recorder);
  const POST = vi.fn(async () => ({ response: { status: 204 } }));
  const DELETE = async () => ({ data: { success: true } });
  const client = { POST, DELETE } as unknown as FrappClient;
  /** Who the app says is signed in, from its next render. */
  const session: { userId: string | null } = { userId: ME };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
      <FrappClientProvider
        client={client}
        userId={session.userId}
        chapterId="c1"
      >
        {children}
      </FrappClientProvider>
    </QueryClientProvider>
  );
  const sent = async () => {
    recorder.away();
    await vi.waitFor(() => expect(POST).toHaveBeenCalled());
    return (POST.mock.calls[0] as unknown as [string, SentRows])[1].body;
  };
  return { recorder, session, wrapper, sent, POST, kept };
}
type SentRows = {
  body: {
    account: string;
    rows: { outcome?: string; name: string; facts?: object }[];
  };
};

afterEach(() => {
  setRecorder(null);
  vi.unstubAllGlobals();
});

it("sends what was recorded as the signed-in member, in their chapter", async () => {
  const { recorder, wrapper, sent, POST } = recorded();
  renderHook(() => useRecorder(false), { wrapper });
  recorder.fact("a-step", { ok: true });
  expect(await sent()).toMatchObject({
    account: ME,
    rows: [{ kind: "fact", name: "a-step", chapter: "c1" }],
  });
  expect(POST).toHaveBeenCalledWith("/v1/rows", expect.anything());
});

it("goes on in the same visit under a second root, and in another after a sign-out", () => {
  const { recorder, session, wrapper } = recorded();
  /** One that reads the session once it is up. */
  const root = () => {
    session.userId = null;
    const view = renderHook(() => useRecorder(false), { wrapper });
    const read = (userId: string | null) => {
      session.userId = userId;
      view.rerender();
    };
    return { ...view, read };
  };
  const opened = recorder.visit();
  const before = root();
  before.read(ME);
  before.unmount();
  const app = root();
  app.read(ME);
  expect(recorder.visit()).toBe(opened);
  app.read(null);
  expect(recorder.visit()).not.toBe(opened);
});

it("records nothing in a chapter that turned it off", () => {
  const { recorder, wrapper, POST } = recorded();
  renderHook(() => useRecorder(true), { wrapper });
  recorder.fact("a-step", { ok: true });
  recorder.away();
  expect(POST).not.toHaveBeenCalled();
});

it("forgets everything a deleted account recorded", async () => {
  const { recorder, wrapper, POST, kept } = recorded();
  const { result } = renderHook(
    () => {
      useRecorder(false);
      return useDeleteAccount();
    },
    { wrapper },
  );
  POST.mockResolvedValue({ response: { status: 503 } });
  recorder.fact("a-step", { ok: true });
  recorder.away();
  await vi.waitFor(() => expect([...kept.values()].join()).toContain("a-step"));
  await act(() => result.current.mutateAsync());
  await vi.waitFor(() => expect([...kept.values()].join()).not.toContain("a-"));
});

it("records an error card once per failure, with why and which request, never its words", async () => {
  const { wrapper, sent } = recorded();
  const refused = {
    statusCode: 403,
    code: "chapter.locked",
    message: "Bob locked this.",
    requestId: "req_0c000000-0000-4000-8000-000000000099",
  };
  const heard = vi.fn();
  const stop = onErrorCard(heard);
  const { rerender } = renderHook(
    ({ error }: { error: unknown }) => {
      useRecorder(false);
      useErrorCardRecord(error);
    },
    { wrapper, initialProps: { error: refused as unknown } },
  );
  // The same refusal, read again.
  rerender({ error: { ...refused } });
  rerender({ error: new TypeError("Network request failed") });
  // Whoever listens hears it as often, until they stop.
  expect(heard).toHaveBeenCalledTimes(2);
  stop();
  const { rows } = await sent();
  expect(rows).toMatchObject([
    {
      kind: "shown",
      name: "error-card",
      outcome: "refused",
      code: "chapter.locked",
      request_id: refused.requestId,
      facts: { status: 403 },
    },
    { outcome: "failed", code: "TypeError", facts: { status: "none" } },
  ]);
  expect(JSON.stringify(rows)).not.toContain("Bob");
  rerender({ error: new Error("One more") });
  expect(heard).toHaveBeenCalledTimes(2);
});

it("says how an upload ended, and that one was going as the app was left", async () => {
  const { recorder, wrapper, sent } = recorded();
  await expect(recordUpload(async () => "quick")).resolves.toBe("quick");
  let fail: (error: Error) => void = () => {};
  const slow = recordUpload(
    () => new Promise<never>((_, reject) => (fail = reject)),
  );
  recorder.away();
  const stopped = new DOMException("Stopped", "AbortError");
  fail(stopped);
  await expect(slow).rejects.toBe(stopped);
  // Recorded before the session was read, and kept for whoever it is.
  renderHook(() => useRecorder(false), { wrapper });
  const { rows } = await sent();
  expect(rows.map(({ name, outcome }) => [name, outcome])).toEqual([
    ["upload", "ok"],
    ["upload", "waiting"],
    ["upload", "abandoned"],
  ]);
});

it("says of each photo of a pick that there was no connection, when it was the ask for their links that failed", async () => {
  const { recorder, wrapper, sent } = recorded();
  renderHook(() => useRecorder(false), { wrapper });
  const noConnection = new TypeError("Failed to fetch");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw noConnection;
    }),
  );
  const { POST } = createFrappClient({
    baseUrl: "http://api.test",
    onCall: recordCall,
  });
  const links = chatPickLinks(2, "chat-1", false, async ({ id, body }) => {
    const params = { path: { id } };
    const { data, error } = await POST("/v1/channels/{id}/upload-urls", {
      params,
      body,
    });
    if (error) throw error;
    return data as never;
  });
  recorder.online(false);
  const photo = {
    filename: "a.jpg",
    content_type: "image/jpeg",
    size_bytes: 1,
  };
  await Promise.all(
    [0, 1].map((index) =>
      links.mint(index, photo as never).catch(recordUploadFailure),
    ),
  );
  recorder.online(true);
  // Left in that very moment, the page was closing and nothing failed.
  await new Promise((resolve) => setTimeout(resolve, 0));
  const { rows } = await sent();
  expect(
    rows
      .filter(({ name }) => name === "upload-failed")
      .map(({ facts }) => facts),
  ).toEqual([
    { kind: "network", status: "none", offline: true },
    { kind: "network", status: "none", offline: true },
  ]);
});
