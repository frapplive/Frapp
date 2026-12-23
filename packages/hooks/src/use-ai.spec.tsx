/** @vitest-environment jsdom */
import type { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  aiAvailableFrom,
  aiConsentKey,
  askAccessFrom,
  useAiChapterSettings,
  useAiConsent,
  useAnswerAiConsent,
  useFrappAiChoice,
  useUpdateAiChapterSettings,
} from "./use-ai";
import {
  AskThreadMemoryContext,
  type AskThreadMemory,
} from "./ask-threads-context";
import { askHistoryKeys } from "./use-ask-history";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const answered = (data: unknown) => ({
  data,
  error: undefined,
  response: { status: 200, ok: true },
});

const refusedWith = (error: { statusCode: number; code?: string }) => ({
  data: undefined,
  error,
  response: { status: error.statusCode, ok: false },
});

/** What a server with no AI answers on every AI route. */
const AI_OFF = refusedWith({ statusCode: 404, code: "ai.not_available" });

const STATE = {
  sheet: {
    version: 1,
    providers: [
      { key: "anthropic", name: "Anthropic" },
      { key: "google", name: "Google" },
    ],
    data: [{ key: "questions", label: "Questions you ask" }],
  },
  answer: null,
  answered_at: null,
  sheet_changed: false,
};

const SETTINGS = {
  ask: false,
  meeting_notes: true,
  chat_source: false,
  nudges: true,
  updated_at: "2026-11-12T03:00:00.000Z",
  can_change: true,
};

describe("the AI hooks", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  const wrapper = (client: unknown, chapterId: string | null = "chapter-1") =>
    createHookWrapper({
      client,
      queryClient,
      chapterId,
      displayName: "AiHookWrapper",
    });

  it("reads a server with AI off as no AI, not as a failure", async () => {
    const GET = vi.fn().mockResolvedValue(AI_OFF);
    const { result } = renderHook(() => useAiConsent(), {
      wrapper: wrapper({ GET }),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
    expect(aiAvailableFrom(result.current)).toBe(false);
  });

  it("says AI is available once the sheet comes back", async () => {
    const GET = vi.fn().mockResolvedValue(answered(STATE));
    const { result } = renderHook(() => useAiConsent(), {
      wrapper: wrapper({ GET }),
    });
    expect(aiAvailableFrom(result.current)).toBeUndefined();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(GET).toHaveBeenCalledWith("/v1/ai/consent", {
      signal: expect.any(AbortSignal),
    });
    expect(aiAvailableFrom(result.current)).toBe(true);
  });

  it("still fails on any other refusal", async () => {
    const GET = vi
      .fn()
      .mockResolvedValue(refusedWith({ statusCode: 500, code: "internal" }));
    const { result } = renderHook(() => useAiConsent(), {
      wrapper: wrapper({ GET }),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(aiAvailableFrom(result.current)).toBeUndefined();
  });

  it("writes the saved answer into the sheet's cache", async () => {
    const saved = {
      ...STATE,
      answer: "yes",
      answered_at: "2026-11-12T03:00:00.000Z",
    };
    const PUT = vi.fn().mockResolvedValue(answered(saved));
    const { result } = renderHook(() => useAnswerAiConsent(), {
      wrapper: wrapper({ PUT }),
    });
    await act(() =>
      result.current.mutateAsync({ sheet_version: 1, answer: "yes" }),
    );
    expect(PUT).toHaveBeenCalledWith("/v1/ai/consent", {
      body: { sheet_version: 1, answer: "yes" },
    });
    expect(queryClient.getQueryData(aiConsentKey)).toEqual(saved);
  });

  it("reads the member's threads again after a No, which deletes them", async () => {
    const threads = askHistoryKeys.list("chapter-1");
    queryClient.setQueryData(threads, []);
    const PUT = vi
      .fn()
      .mockImplementation((_path: string, { body }) =>
        Promise.resolve(answered({ ...STATE, answer: body.answer })),
      );
    const { result } = renderHook(() => useAnswerAiConsent(), {
      wrapper: wrapper({ PUT }),
    });
    await act(() =>
      result.current.mutateAsync({ sheet_version: 1, answer: "yes" }),
    );
    expect(queryClient.getQueryState(threads)?.isInvalidated).toBe(false);
    await act(() =>
      result.current.mutateAsync({ sheet_version: 1, answer: "no" }),
    );
    expect(queryClient.getQueryState(threads)?.isInvalidated).toBe(true);
  });

  it("drops the answered threads held here on a No, and none on a Yes", async () => {
    const forgetAnswered = vi.fn();
    const PUT = vi
      .fn()
      .mockImplementation((_path: string, { body }) =>
        Promise.resolve(answered({ ...STATE, answer: body.answer })),
      );
    const Under = wrapper({ PUT });
    const { result } = renderHook(() => useAnswerAiConsent(), {
      wrapper: ({ children }) => (
        <Under>
          <AskThreadMemoryContext.Provider
            value={{ forgetAnswered } as unknown as AskThreadMemory}
          >
            {children}
          </AskThreadMemoryContext.Provider>
        </Under>
      ),
    });
    await act(() =>
      result.current.mutateAsync({ sheet_version: 1, answer: "yes" }),
    );
    expect(forgetAnswered).not.toHaveBeenCalled();
    await act(() =>
      result.current.mutateAsync({ sheet_version: 1, answer: "no" }),
    );
    expect(forgetAnswered).toHaveBeenCalledTimes(1);
  });

  it("reads the sheet again when the answer was to an old version", async () => {
    queryClient.setQueryData(aiConsentKey, STATE);
    const PUT = vi
      .fn()
      .mockResolvedValue(
        refusedWith({ statusCode: 409, code: "ai.consent.stale_sheet" }),
      );
    const { result } = renderHook(() => useAnswerAiConsent(), {
      wrapper: wrapper({ PUT }),
    });
    await expect(
      act(() => result.current.mutateAsync({ sheet_version: 1, answer: "no" })),
    ).rejects.toMatchObject({ code: "ai.consent.stale_sheet" });
    expect(queryClient.getQueryState(aiConsentKey)?.isInvalidated).toBe(true);
  });

  it("reads the active chapter's switches, and nothing without a chapter", async () => {
    const GET = vi.fn().mockResolvedValue(answered(SETTINGS));
    const { result } = renderHook(() => useAiChapterSettings(), {
      wrapper: wrapper({ GET }),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(SETTINGS);

    const idle = vi.fn();
    const { result: none } = renderHook(() => useAiChapterSettings(), {
      wrapper: wrapper({ GET: idle }, null),
    });
    expect(none.current.fetchStatus).toBe("idle");
    expect(idle).not.toHaveBeenCalled();
  });

  it("replaces the switches with what the server saved", async () => {
    const saved = { ...SETTINGS, ask: true };
    const PATCH = vi.fn().mockResolvedValue(answered(saved));
    const { result } = renderHook(
      () => ({
        update: useUpdateAiChapterSettings(),
        settings: useAiChapterSettings({ enabled: false }),
      }),
      { wrapper: wrapper({ PATCH }) },
    );
    await act(() => result.current.update.mutateAsync({ ask: true }));
    expect(PATCH).toHaveBeenCalledWith("/v1/ai/settings", {
      body: { ask: true },
    });
    await waitFor(() => expect(result.current.settings.data).toEqual(saved));
  });
});

describe("Meet Frapp Intelligence's answers (#4790)", () => {
  let queryClient: QueryClient;
  beforeEach(() => {
    queryClient = createTestQueryClient();
  });
  const wrapper = (client: unknown) =>
    createHookWrapper({
      client,
      queryClient,
      chapterId: "chapter-1",
      displayName: "MeetAiWrapper",
    });

  it("Continue records the yes, and never reads or writes the chapter's switches (#5294)", async () => {
    // A chapter's switches start on; a president's Continue used to turn
    // them on too, which nothing needs now.
    const GET = vi.fn((path: string) =>
      Promise.resolve(answered(path === "/v1/ai/consent" ? STATE : SETTINGS)),
    );
    const PUT = vi
      .fn()
      .mockResolvedValue(answered({ ...STATE, answer: "yes" }));
    const PATCH = vi.fn();
    const { result } = renderHook(() => useFrappAiChoice(), {
      wrapper: wrapper({ GET, PUT, PATCH }),
    });
    await waitFor(() => expect(result.current.consent).toBeTruthy());
    await act(async () => {
      await expect(result.current.turnOn()).resolves.toBe(true);
    });
    expect(PUT).toHaveBeenCalledWith("/v1/ai/consent", {
      body: { sheet_version: 1, answer: "yes" },
    });
    expect(PATCH).not.toHaveBeenCalled();
    expect(GET).not.toHaveBeenCalledWith("/v1/ai/settings", expect.anything());
  });

  it("Not now records a No", async () => {
    const GET = vi.fn().mockResolvedValue(answered(STATE));
    const PUT = vi.fn().mockResolvedValue(answered({ ...STATE, answer: "no" }));
    const { result } = renderHook(() => useFrappAiChoice(), {
      wrapper: wrapper({ GET, PUT }),
    });
    await act(async () => {
      await result.current.notNow();
    });
    expect(PUT).toHaveBeenCalledWith("/v1/ai/consent", {
      body: { sheet_version: 1, answer: "no" },
    });
  });
});

describe("askAccessFrom: whether a member has Ask, or it is not known yet (#4713)", () => {
  const known = {
    available: true as boolean | undefined,
    ask: true as boolean | undefined,
    permissions: ["ai:use"] as readonly string[] | undefined,
  };

  it("is yes only with all three reads in and saying so", () => {
    expect(askAccessFrom(known)).toBe("yes");
    expect(askAccessFrom({ ...known, permissions: ["*"] })).toBe("yes");
  });

  it("is no as soon as any one read rules it out, whatever the others are", () => {
    expect(askAccessFrom({ ...known, available: false })).toBe("no");
    expect(askAccessFrom({ ...known, ask: false })).toBe("no");
    expect(askAccessFrom({ ...known, permissions: ["chat:send"] })).toBe("no");
    expect(askAccessFrom({ ...known, permissions: [] })).toBe("no");
    // The usual member: no `ai:use`, and the AI reads still in flight. Their
    // `@Frapp` is ordinary text and must not be held.
    expect(
      askAccessFrom({
        available: undefined,
        ask: undefined,
        permissions: ["chat:send"],
      }),
    ).toBe("no");
    // The server has no AI: the switches are never read.
    expect(
      askAccessFrom({
        available: false,
        ask: undefined,
        permissions: undefined,
      }),
    ).toBe("no");
  });

  it("is unknown while a read it rests on has no answer, in flight or failed", () => {
    expect(askAccessFrom({ ...known, available: undefined })).toBe("unknown");
    expect(askAccessFrom({ ...known, ask: undefined })).toBe("unknown");
    expect(askAccessFrom({ ...known, permissions: undefined })).toBe("unknown");
    expect(
      askAccessFrom({
        available: undefined,
        ask: undefined,
        permissions: undefined,
      }),
    ).toBe("unknown");
  });
});
