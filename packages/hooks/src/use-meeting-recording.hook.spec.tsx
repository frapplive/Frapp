/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** What the server answers for each route, as it stands now. */
const server = vi.hoisted(() => ({
  recording: "transcribing",
  draft: { status: "none", requested_at: null } as {
    status: string;
    requested_at: string | null;
  },
  minutes: "",
}));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => ({
    GET: async (path: string) => ({
      response: { status: 200 },
      data: path.endsWith("/recording")
        ? { status: server.recording }
        : path.endsWith("/draft")
          ? { ...server.draft }
          : { id: "m1", content: server.minutes },
    }),
  }),
  useActiveChapterId: () => "chapter-1",
}));
vi.mock("./chapter-gates", () => ({
  useChatOnly: () => false,
  useMeetingsOn: () => true,
}));

const { useMeeting, useMeetingDraft, useMeetingRecording } =
  await import("./use-meetings");

/**
 * A page left open while its recording becomes minutes (#8011): what it reads
 * goes from being transcribed to being drafted to the draft, and never says
 * in between that there is neither.
 */
const open = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const seen: string[] = [];
  const page = renderHook(
    () => {
      const recording = useMeetingRecording("m1").data?.status;
      const draft = useMeetingDraft("m1").data?.status;
      const minutes = (useMeeting("m1").data as unknown as { content?: string })
        ?.content;
      const now =
        recording === "transcribing" || draft === "drafting"
          ? "drafting"
          : minutes || "nothing";
      if (recording && draft && seen.at(-1) !== now) seen.push(now);
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return { seen, page };
};
const later = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(server, {
    recording: "transcribing",
    draft: { status: "none", requested_at: null },
    minutes: "",
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a page open while its recording becomes minutes", () => {
  it("goes from Drafting minutes straight to the draft, however late the draft is asked for", async () => {
    const { seen } = open();
    await later(100);
    server.recording = "ready";
    // The next look finds it transcribed, its draft not asked for yet.
    await later(6000);
    expect(seen).toEqual(["drafting"]);
    server.draft = { status: "drafting", requested_at: "7:49" };
    await later(3000);
    server.draft = { status: "applied", requested_at: "7:49" };
    server.minutes = "the minutes";
    await later(3000);
    expect(seen).toEqual(["drafting", "the minutes"]);
  });

  it("reads the minutes again when a draft went in between two looks", async () => {
    const { seen } = open();
    await later(100);
    server.recording = "ready";
    server.draft = { status: "applied", requested_at: "7:49" };
    server.minutes = "the minutes";
    await later(8000);
    expect(seen).toEqual(["drafting", "the minutes"]);
  });

  it("stops waiting for a draft that isn't coming", async () => {
    const { seen } = open();
    await later(100);
    server.recording = "ready";
    await later(15_000);
    expect(seen).toEqual(["drafting", "nothing"]);
  });
});
