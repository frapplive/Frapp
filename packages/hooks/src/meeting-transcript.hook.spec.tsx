import { createElement, type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MEETING_DRAFT_FAILURE_COPY,
  MEETING_NOTES_COPY,
  MEETING_NOTES_MAX_LENGTH,
} from "@repo/validation";

const api = vi.hoisted(() => ({
  GET: vi.fn(),
  PUT: vi.fn(),
  POST: vi.fn(),
  calls: [] as string[],
}));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => api,
  useActiveChapterId: () => "chapter-1",
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: undefined }),
}));
vi.mock("./use-user", () => ({ usePermissionList: () => [] }));

import { useSendMeetingTranscript } from "./meeting-transcript";

/**
 * Upload a transcript from a Start minutes menu (#8045 step 5): the
 * transcript goes under the officer's notes, the notes are saved first, and
 * the draft is asked for against the version read after that save.
 */
describe("useSendMeetingTranscript", () => {
  let queryClient: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    api.calls = [];
    api.GET.mockReset();
    api.GET.mockImplementation(async (path: string) => {
      api.calls.push(`GET ${path}`);
      return path.endsWith("/notes")
        ? { data: { mine: { notes: "Dues talk" }, takers: [] }, error: undefined }
        : { data: { id: "m1", updated_at: "2026-12-16T01:00:00Z" }, error: undefined };
    });
    api.PUT.mockReset();
    api.PUT.mockImplementation(async (path: string, init: { body: unknown }) => {
      api.calls.push(`PUT ${path}`);
      return { data: { mine: init.body, takers: [] }, error: undefined };
    });
    api.POST.mockReset();
    api.POST.mockImplementation(async (path: string) => {
      api.calls.push(`POST ${path}`);
      return { data: { status: "drafting" }, error: undefined };
    });
  });

  const send = async () => {
    const { result } = renderHook(() => useSendMeetingTranscript(), { wrapper });
    let answer: unknown;
    await act(async () => {
      answer = await result.current.send({
        meetingId: "m1",
        eventStart: "2026-12-15T23:00:00Z",
        transcript: "Tess: Call to order",
      });
    });
    return answer;
  };

  it("puts the transcript under the notes, saves them, then drafts against the newer version", async () => {
    expect(await send()).toEqual({ ok: true });
    expect(api.calls).toEqual([
      "GET /v1/meetings/{id}/notes",
      // The save's own read: no screen here holds the notes.
      "GET /v1/meetings/{id}/notes",
      "PUT /v1/meetings/{id}/notes",
      "GET /v1/meetings/{id}",
      "POST /v1/meetings/{id}/draft",
    ]);
    const joined = "Dues talk\n\nTess: Call to order";
    expect(api.PUT.mock.calls[0]![1].body).toEqual({ notes: joined });
    expect(api.POST.mock.calls[0]![1].body).toMatchObject({
      expected_updated_at: "2026-12-16T01:00:00Z",
    });
  });

  it("keeps the transcript in the saved notes when the draft is refused, and says why", async () => {
    api.POST.mockImplementation(async () => ({
      data: undefined,
      error: { code: "ai.consent.required", message: "no" },
      response: { status: 403 },
    }));
    expect(await send()).toEqual({
      ok: false,
      problem: MEETING_DRAFT_FAILURE_COPY.consent_required,
    });
    expect(api.PUT).toHaveBeenCalledTimes(1);
  });

  it("refuses notes and transcript past the limit, saving and drafting nothing", async () => {
    const long = "a".repeat(MEETING_NOTES_MAX_LENGTH);
    api.GET.mockImplementation(async () => ({
      data: { mine: { notes: long }, takers: [] },
      error: undefined,
    }));
    const joined = long.length + 2 + "Tess: Call to order".length;
    expect(await send()).toEqual({
      ok: false,
      problem: MEETING_NOTES_COPY.tooLong(MEETING_NOTES_MAX_LENGTH, joined),
    });
    expect(api.PUT).not.toHaveBeenCalled();
    expect(api.POST).not.toHaveBeenCalled();
  });
});
