/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { createFrappClient } from "@repo/api-sdk";
import { rushCandidateFixture, rushPipelineFixture } from "./rush-fixtures";
import { rushPipelineAccess } from "./rush-pipeline";
import {
  canClaimRushSignup,
  RUSH_SIGNUPS_CARD_SHOWN,
  rushSignupLine,
  rushSignupsCardTitle,
  rushSignupsOnCard,
  useRushSignupsCard,
} from "./rush-signups-card";
import { FrappClientProvider } from "./use-frapp-client";
import type { RushPipeline, RushPipelineCandidate } from "./use-rush-pipeline";

/**
 * The day's sign-ups card (#5985): what it is called as the days pass, who is
 * on it, what a row says, who may claim one, and when it reads again.
 */

const ME = "u-me";
const CHAPTER = "chapter-1";
const people = vi.hoisted(() => ({
  permissions: [] as string[] | undefined,
  viewer: "u-me" as string | null,
}));
vi.mock("./use-user", async (actual) => ({
  ...(await actual<typeof import("./use-user")>()),
  useViewerUserId: () => people.viewer,
  useMyPermissions: () => ({
    data: people.permissions ? { permissions: people.permissions } : undefined,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("./use-members", async (actual) => ({
  ...(await actual<typeof import("./use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u-me" ? "Finn Gallagher" : null),
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

// One day in New York, winter time.
const DAY = {
  day: "2026-12-21",
  starts_at: "2026-12-21T05:00:00.000Z",
  ends_at: "2026-12-22T05:00:00.000Z",
  newest_at: "2026-12-21T18:00:00.000Z",
};
const WORKS = ["members:view", "rush:view", "rush:add"];

const signedUp = (
  id: string,
  at: string,
  over: Partial<RushPipelineCandidate> = {},
) =>
  rushCandidateFixture({
    id,
    display_name: `Prospect ${id}`,
    origin: "pnm",
    sign_up: { at, class_year: 2029, referrer_name: null },
    ...over,
  });

describe("rushSignupsCardTitle", () => {
  const at = (iso: string) => rushSignupsCardTitle(DAY, Date.parse(iso));

  it("is today until the card's own midnight, whatever the reader's zone", () => {
    expect(at("2026-12-21T18:00:00Z")).toBe("Sign-ups today");
    // Already the 22nd in UTC and east of it.
    expect(at("2026-12-22T04:59:59Z")).toBe("Sign-ups today");
    // A device clock that runs slow.
    expect(at("2026-12-20T18:00:00Z")).toBe("Sign-ups today");
  });

  it("then yesterday, the weekday for a week, and the date after", () => {
    expect(at("2026-12-22T05:00:00Z")).toBe("Sign-ups yesterday");
    expect(at("2026-12-23T05:00:00Z")).toBe("Sign-ups Monday");
    expect(at("2026-12-28T04:59:59Z")).toBe("Sign-ups Monday");
    expect(at("2026-12-28T05:00:00Z")).toBe("Sign-ups Monday, December 21");
    expect(at("2027-01-05T05:00:00Z")).toBe(
      "Sign-ups Monday, December 21, 2026",
    );
  });
});

describe("rushSignupsOnCard", () => {
  it("lists the card's day by its bounds, newest first", () => {
    const rows = [
      signedUp("first", DAY.starts_at),
      signedUp("before", "2026-12-21T04:59:59.999Z"),
      signedUp("last", "2026-12-22T04:59:59.999Z"),
      signedUp("next", DAY.ends_at),
      rushCandidateFixture({ id: "added", created_at: DAY.newest_at }),
    ];
    expect(rushSignupsOnCard(rows, DAY).map((c) => c.id)).toEqual([
      "last",
      "first",
    ]);
  });
});

describe("rushSignupLine", () => {
  const line = (class_year: number | null, referrer_name: string | null) =>
    rushSignupLine({ sign_up: { at: "", class_year, referrer_name } });

  it("says as much as they gave", () => {
    expect(line(2029, "Trevor Nakamura")).toBe(
      "2029 · Referred by Trevor Nakamura",
    );
    expect(line(2029, null)).toBe("2029");
    expect(line(null, "Trevor Nakamura")).toBe("Referred by Trevor Nakamura");
    expect(line(null, null)).toBe("");
  });
});

describe("canClaimRushSignup", () => {
  const access = (...keys: string[]) =>
    rushPipelineAccess(["members:view", "rush:view", ...keys]);
  const claims = (
    over: Partial<RushPipelineCandidate>,
    keys: string[],
    viewer: string | null = ME,
  ) =>
    canClaimRushSignup(
      signedUp("p", DAY.newest_at, over),
      access(...keys),
      viewer,
    );

  it("is for a prospect nobody has, by a role that adds or manages", () => {
    expect(claims({}, ["rush:add"])).toBe(true);
    expect(claims({}, ["rush:manage"])).toBe(true);
    expect(claims({}, [])).toBe(false);
    expect(claims({}, ["rush:add"], null)).toBe(false);
  });

  it("is never for one someone has, one whose recruitment is over, or yourself", () => {
    for (const keys of [["rush:add"], ["rush:manage"]]) {
      expect(claims({ owner_id: "u-other" }, keys)).toBe(false);
      expect(claims({ owner_id: ME }, keys)).toBe(false);
      expect(claims({ closed_reason: "withdrew" }, keys)).toBe(false);
      expect(claims({ user_id: ME }, keys)).toBe(false);
    }
  });
});

describe("useRushSignupsCard", () => {
  let list: RushPipeline;
  const GET = vi.fn();
  const PUT = vi.fn();

  beforeEach(() => {
    people.permissions = WORKS;
    people.viewer = ME;
    list = rushPipelineFixture({
      candidates: Array.from({ length: 6 }, (_, i) =>
        signedUp(`${i}`, `2026-12-21T1${i}:00:00.000Z`),
      ),
    });
    GET.mockReset().mockImplementation(async () => ({ data: list }));
    PUT.mockReset().mockResolvedValue({ data: {} });
  });

  const cache = () =>
    new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
  const start = (
    over: { recruitmentOff?: boolean; queryClient?: QueryClient } = {},
  ) => {
    const queryClient = over.queryClient ?? cache();
    const onRefused = vi.fn();
    const client = { GET, PUT } as unknown as ReturnType<
      typeof createFrappClient
    >;
    const hook = renderHook(
      ({ payload }) =>
        useRushSignupsCard(payload, {
          recruitmentOff: over.recruitmentOff ?? false,
          onRefused,
        }),
      {
        initialProps: { payload: DAY },
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={queryClient}>
            <FrappClientProvider client={client} chapterId={CHAPTER}>
              {children}
            </FrappClientProvider>
          </QueryClientProvider>
        ),
      },
    );
    return { ...hook, onRefused };
  };
  const ready = async (hook: ReturnType<typeof start>) => {
    await waitFor(() => expect(hook.result.current.state).toBe("ready"));
    const card = hook.result.current;
    if (card.state !== "ready") throw new Error("not ready");
    return card;
  };

  it("shows the newest few, then all of them and back", async () => {
    const hook = start();
    expect(hook.result.current.state).toBe("loading");
    const card = await ready(hook);
    expect(card.count).toBe(6);
    expect(card.rows.map((row) => row.id)).toEqual(["5", "4", "3", "2"]);
    expect(card.rows).toHaveLength(RUSH_SIGNUPS_CARD_SHOWN);
    expect(card.more?.label).toBe("Show all 6");
    act(() => card.more?.toggle());
    const opened = await ready(hook);
    expect(opened.rows).toHaveLength(6);
    expect(opened.more?.label).toBe("Show fewer");
  });

  it("reads again when the message moves, and not on every render", async () => {
    const hook = start();
    await ready(hook);
    const reads = GET.mock.calls.length;
    hook.rerender({ payload: { ...DAY } });
    expect(GET).toHaveBeenCalledTimes(reads);

    list = {
      ...list,
      candidates: [
        ...list.candidates,
        signedUp("new", "2026-12-21T19:00:00.000Z"),
      ],
    };
    hook.rerender({
      payload: { ...DAY, newest_at: "2026-12-21T19:00:00.000Z" },
    });
    await waitFor(() =>
      expect(hook.result.current).toMatchObject({ state: "ready", count: 7 }),
    );
    expect(GET).toHaveBeenCalledTimes(reads + 1);
  });

  it("reads again on opening when the list in hand is older than the last sign-up", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const queryClient = cache();
      // Read before the day's last sign-up, and again after it.
      vi.setSystemTime("2026-12-21T17:00:00.000Z");
      const first = start({ queryClient });
      await ready(first);
      first.unmount();
      const reads = GET.mock.calls.length;
      vi.setSystemTime("2026-12-21T19:00:00.000Z");
      await ready(start({ queryClient }));
      await waitFor(() => expect(GET).toHaveBeenCalledTimes(reads + 1));

      const third = start({ queryClient });
      await ready(third);
      expect(GET).toHaveBeenCalledTimes(reads + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("claims for the viewer, whose face takes the button's place", async () => {
    const hook = start();
    const card = await ready(hook);
    list = {
      ...list,
      candidates: list.candidates.map((c) =>
        c.id === "5" ? { ...c, owner_id: ME, owner_name: "Finn Gallagher" } : c,
      ),
    };
    act(() => card.rows[0]?.claim?.());
    await waitFor(() =>
      expect(hook.result.current).toMatchObject({
        rows: [
          { id: "5", owner: { name: "Finn Gallagher" }, claim: null },
          {},
          {},
          {},
        ],
      }),
    );
    expect(PUT).toHaveBeenCalledWith(
      "/v1/rush/candidates/{id}/owner",
      expect.objectContaining({
        params: { path: { id: "5" } },
        // Not from someone who took them since this list was read.
        body: { owner_id: ME, only_if_unowned: true },
      }),
    );
  });

  it("says each refusal of two quick claims", async () => {
    PUT.mockResolvedValue({ error: { statusCode: 409, message: "taken" } });
    const hook = start();
    const card = await ready(hook);
    act(() => {
      card.rows[0]?.claim?.();
      card.rows[1]?.claim?.();
    });
    await waitFor(() => expect(hook.onRefused).toHaveBeenCalledTimes(2));
    expect(hook.onRefused.mock.calls.flat().sort()).toEqual([
      "Couldn't change Prospect 4's owner. Someone else claimed them first.",
      "Couldn't change Prospect 5's owner. Someone else claimed them first.",
    ]);
  });

  it("offers no claim to a role that only reads", async () => {
    people.permissions = ["members:view", "rush:view"];
    const card = await ready(start());
    expect(card.rows.every((row) => row.claim === null)).toBe(true);
  });

  it("is its title alone, and reads nothing, for a viewer who can't see prospects or with Recruitment off", () => {
    people.permissions = ["members:view"];
    expect(start().result.current.state).toBe("hidden");
    people.permissions = WORKS;
    expect(start({ recruitmentOff: true }).result.current.state).toBe("hidden");
    expect(GET).not.toHaveBeenCalled();
  });

  it("waits for the viewer's permissions before saying they can't", () => {
    people.permissions = undefined;
    expect(start().result.current.state).toBe("loading");
  });

  it("offers another try when the read fails", async () => {
    GET.mockImplementationOnce(async () => ({ error: { statusCode: 500 } }));
    const hook = start();
    await waitFor(() => expect(hook.result.current.state).toBe("failed"));
    const card = hook.result.current;
    act(() => {
      if (card.state === "failed") card.retry();
    });
    expect((await ready(hook)).count).toBe(6);
  });
});
