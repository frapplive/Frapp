import { createElement, type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ POST: vi.fn(), DELETE: vi.fn(), GET: vi.fn() }));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => api,
  useActiveChapterId: () => "chapter-1",
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: undefined }),
}));
vi.mock("./use-user", () => ({ usePermissionList: () => [] }));

import {
  useDiscardMeetingDraft,
  useRequestMeetingDraft,
  type MeetingNotesState,
} from "./use-meetings";

const NOTES_KEY = ["meetings", "chapter-1", "notes", "m1"];
const held = (notes: string): MeetingNotesState => ({
  meeting: {
    id: "m1",
    event_id: null,
    event_name: "Chapter",
    event_start_time: "2026-11-29T19:00:00.000Z",
    meeting_type: "chapter",
    author_name: "Tess Vaughn",
  },
  role: "editor",
  mine: { notes, updated_at: null, held: null },
  takers: [],
  others_count: 0,
  can_add: true,
  joined: true,
});

/**
 * Asking for a draft and clearing one both change the caller's own notes on
 * the server. The notes read holds the same text and the recorder builds
 * every note on it, so each keeps that read in step (#8045).
 */
describe("the notes read after a draft is asked for or cleared", () => {
  let queryClient: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  const notes = () =>
    queryClient.getQueryData<MeetingNotesState | null>(NOTES_KEY)?.mine.notes;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(NOTES_KEY, held("7:02 PM Kitchen crews vote"));
    api.POST.mockReset();
    api.POST.mockResolvedValue({ data: { status: "drafting" }, error: undefined });
    api.DELETE.mockReset();
    api.DELETE.mockResolvedValue({ error: undefined });
  });

  it("holds the notes a draft was asked with", async () => {
    const { result } = renderHook(() => useRequestMeetingDraft(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        id: "m1",
        body: { notes: "Formal moves to February 20" } as never,
      });
    });
    expect(notes()).toBe("Formal moves to February 20");
    expect(queryClient.getQueryState(NOTES_KEY)?.isInvalidated).toBe(true);
  });

  it("is emptied when the notes are cleared, and left when they are kept", async () => {
    const { result } = renderHook(() => useDiscardMeetingDraft(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ id: "m1", keepNotes: true });
    });
    expect(notes()).toBe("7:02 PM Kitchen crews vote");
    await act(async () => {
      await result.current.mutateAsync({ id: "m1" });
    });
    expect(notes()).toBe("");
    expect(queryClient.getQueryState(NOTES_KEY)?.isInvalidated).toBe(true);
  });
});
