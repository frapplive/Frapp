import { act, renderHook, waitFor } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AWAY_AFTER_MS } from "@repo/validation";
import { AWAY_SUMMARY_EVENT } from "./away-updates";
import { createHookWrapper } from "./test-utils";
import { useAwayCard } from "./use-away-card";
import {
  forgetAwayStretches,
  useAwayStretch,
  type AwayHost,
} from "./use-away-stretch";

const NOW = Date.now();
const SINCE = NOW - AWAY_AFTER_MS - 60_000;
const recent = new Date(NOW - 60 * 60_000).toISOString();

const data = vi.hoisted(() => ({
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  unreadAt: 0,
  reread: vi.fn(),
  surfaces: { ready: true, catchUp: true },
  answer: "yes" as "yes" | "no" | null,
}));

vi.mock("./shared-conversations", () => ({
  useAllChannels: () => ({
    data: [
      { id: "social", name: "social", type: "PUBLIC" },
      { id: "exec", name: "exec", type: "PRIVATE" },
      { id: "rush", name: "rush", type: "PUBLIC" },
      { id: "house", name: "house", type: "PUBLIC" },
      { id: "dm", name: "", type: "DM" },
      { id: "presidents", name: "Presidents", type: "COUNCIL_JOB" },
    ],
  }),
  useAllUnread: () => ({
    data: data.unread,
    dataUpdatedAt: data.unreadAt,
    refetch: data.reread,
  }),
  useAllLatest: () => ({
    data: ["social", "exec", "rush", "house", "dm", "presidents"].map((id) => ({
      channel_id: id,
      created_at: recent,
      content: "See you there",
      sender_id: "other",
      kind: "TEXT",
    })),
    dataUpdatedAt: Date.now(),
    refetch: vi.fn(),
  }),
  useAllLevels: () => ({ data: [], isPending: false }),
}));
vi.mock("./use-user", () => ({ useViewerUserId: () => "me" }));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ nameFor: () => null }),
}));
vi.mock("./use-ai-surfaces", () => ({ useAiSurfaces: () => data.surfaces }));
vi.mock("./use-ai", () => ({
  useAiConsent: () => ({ data: { answer: data.answer } }),
}));

const host: AwayHost = {
  read: async () => String(SINCE),
  write: () => undefined,
  isShowing: () => true,
  onShowingChange: () => () => undefined,
};

const point = (id: string, channel_id: string) => ({
  kind: "date",
  text: `About ${id}`,
  channel_id,
  message_id: id,
  thread_root_id: null,
  author_name: "Jordan Park",
});
const summarized = (points = [point("m1", "social"), point("m2", "exec")]) => ({
  data: {
    status: "summarized",
    reason: null,
    points,
    summary_id: "s1",
    report_receipt: "sealed",
  },
  response: { ok: true, status: 200 },
});

const post = vi.fn();
const send = vi.fn();

function open(options: { off?: boolean } = {}) {
  const Inner = createHookWrapper({ client: { POST: post } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StrictMode>
      <Inner>{children}</Inner>
    </StrictMode>
  );
  return renderHook(
    () => {
      const hold = useAwayStretch({
        viewerId: "me",
        chapterId: "ch",
        watching: true,
        host,
      });
      // The card is drawn only while there is a stretch; a hook can't be, so
      // it is given an ended one instead.
      const card = useAwayCard({
        stretch: hold.stretch ?? {
          key: "",
          since: SINCE,
          at: 0,
          ids: null,
          summary: { state: "undecided" },
          gone: new Set(),
          reported: false,
        },
        hold: hold.stretch ? hold : { ...hold, claimSummary: () => false },
        ai: { council: false, off: options.off },
        send,
      });
      return hold.stretch ? card : null;
    },
    { wrapper },
  );
}

const unread = (counts: Record<string, number>) =>
  Object.entries(counts).map(([channel_id, unread_count]) => ({
    channel_id,
    unread_count,
    mention_count: 0,
  }));

beforeEach(() => {
  forgetAwayStretches();
  data.unread = unread({ social: 8, exec: 4, rush: 2, house: 1, dm: 30 });
  data.unreadAt = Date.now();
  data.surfaces = { ready: true, catchUp: true };
  data.answer = "yes";
  post.mockReset();
  send.mockReset();
  data.reread.mockReset();
});

const lines = (card: ReturnType<typeof useAwayCard>) =>
  card?.shows.kind === "lines" ? card.shows.lines.map((l) => l.text) : null;
const rows = (card: ReturnType<typeof useAwayCard>) =>
  card?.shows.kind === "plain" ? card.shows.rows.map((r) => r.name) : null;

describe("useAwayCard", () => {
  it("asks for one summary, holds its place, then shows its lines", async () => {
    let answer: (value: unknown) => void = () => undefined;
    post.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result, rerender } = open();
    await waitFor(() => expect(result.current?.shows.kind).toBe("loading"));
    rerender();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/v1/ai/away-summary", {
      body: { since: new Date(SINCE).toISOString() },
    });
    await act(async () => answer(summarized()));
    expect(lines(result.current)).toEqual(["About m1", "About m2"]);
    expect(send.mock.calls).toEqual([
      [
        AWAY_SUMMARY_EVENT,
        {
          outcome: "summarized",
          reason: null,
          line_count: 2,
          unread_count: 15,
        },
      ],
    ]);
  });

  it.each([
    [
      "Frapp Intelligence is off",
      () => (data.surfaces.catchUp = false),
      "ai_off",
    ],
    ["the member said no", () => (data.answer = "no"), "not_turned_on"],
    [
      "there is little new, a direct message aside",
      () => (data.unread = unread({ social: 8, exec: 1, dm: 30 })),
      "few_messages",
    ],
    [
      "most of what is new is between chapters, which Frapp Intelligence never reads",
      () => (data.unread = unread({ social: 8, presidents: 30 })),
      "few_messages",
    ],
  ])(
    "shows last messages when %s, and asks nothing",
    async (_, set, reason) => {
      set();
      const { result } = open();
      await waitFor(() => expect(rows(result.current)).toContain("social"));
      expect(post).not.toHaveBeenCalled();
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]?.[1]).toMatchObject({
        outcome: "not_asked",
        reason,
      });
    },
  );

  it("asks nothing in a role preview", async () => {
    const { result } = open({ off: true });
    await waitFor(() => expect(rows(result.current)).not.toBeNull());
    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    ["fails", () => post.mockRejectedValue(new Error("down")), "failed"],
    [
      "finds nothing",
      () =>
        post.mockResolvedValue({
          ...summarized([]),
          data: { ...summarized([]).data, status: "not_found" },
        }),
      "not_found",
    ],
  ])(
    "falls back to three last messages when it %s",
    async (_, set, outcome) => {
      set();
      const { result } = open();
      await waitFor(() =>
        expect(rows(result.current)).toEqual(["social", "exec", "rush"]),
      );
      expect(post).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]?.[1]).toMatchObject({ outcome });
    },
  );

  it("drops a line once opened or read, for good, and then is gone", async () => {
    post.mockResolvedValue(
      summarized([
        point("m1", "social"),
        point("m2", "exec"),
        point("m3", "rush"),
      ]),
    );
    const { result, rerender } = open();
    await waitFor(() => expect(lines(result.current)).toHaveLength(3));
    const shows = result.current!.shows;
    act(() => {
      if (shows.kind === "lines") result.current!.opened(shows.lines[0]!);
    });
    expect(lines(result.current)).toEqual(["About m2", "About m3"]);

    data.unread = unread({ social: 8, exec: 0, rush: 2 });
    rerender();
    expect(lines(result.current)).toEqual(["About m3"]);
    // A new message there is no part of the time away.
    data.unread = unread({ social: 8, rush: 2, exec: 1 });
    rerender();
    expect(lines(result.current)).toEqual(["About m3"]);

    data.unread = unread({ social: 0, rush: 0, exec: 0 });
    rerender();
    await waitFor(() => expect(result.current).toBeNull());
  });

  it("keeps a thread reply's line while its mention waits, and through another chapter's counts", async () => {
    post.mockResolvedValue(summarized());
    const { result, rerender } = open();
    await waitFor(() => expect(lines(result.current)).toHaveLength(2));
    data.unread = [
      { channel_id: "social", unread_count: 0, mention_count: 1 },
      ...unread({ exec: 4 }),
    ];
    rerender();
    expect(lines(result.current)).toHaveLength(2);
    data.unread = unread({ elsewhere: 3 });
    rerender();
    expect(lines(result.current)).toHaveLength(2);
    data.unread = unread({ social: 0, exec: 4 });
    rerender();
    expect(lines(result.current)).toEqual(["About m2"]);
  });

  it("offers a report until one is sent, and leaves on its close mark", async () => {
    post.mockResolvedValue(summarized());
    const { result } = open();
    await waitFor(() =>
      expect(result.current?.shows).toMatchObject({
        report: { summaryId: "s1", receipt: "sealed" },
      }),
    );
    act(() => result.current!.reported());
    expect(result.current?.shows).toMatchObject({ report: null });
    act(() => result.current!.close());
    expect(result.current).toBeNull();
  });

  it("reads counts kept from before the absence again before it judges", async () => {
    data.unread = [];
    data.unreadAt = SINCE;
    data.surfaces.catchUp = false;
    const { result, rerender } = open();
    await waitFor(() => expect(data.reread).toHaveBeenCalled());
    expect(result.current).toBeNull();
    data.unread = unread({ social: 3 });
    data.unreadAt = Date.now();
    rerender();
    await waitFor(() => expect(rows(result.current)).toEqual(["social"]));
  });

  it("waits to hear whether Frapp Intelligence is on", async () => {
    data.surfaces = { ready: false, catchUp: false };
    const { result, rerender } = open();
    await act(async () => undefined);
    expect(result.current).toBeNull();
    expect(send).not.toHaveBeenCalled();
    data.surfaces = { ready: true, catchUp: true };
    post.mockResolvedValue(summarized());
    rerender();
    await waitFor(() => expect(lines(result.current)).toHaveLength(2));
  });
});
