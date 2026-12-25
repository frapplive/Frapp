import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AFFILIATION_SCHOOL_UNVERIFIED_CODE,
  CHANNELS_HOME_WORDS,
  COUNCIL_ASK_WORDS,
  COUNCIL_INVITE_WORDS,
  COUNCIL_REQUEST_WORDS,
} from "@repo/validation";
import {
  councilChapterWaiting,
  councilQuestion,
  useCouncilAnswer,
  useCouncilAsk,
  type CouncilWaiting,
} from "./council-joining";
import { needsYouKeys, type NeedsYouRead } from "./needs-you";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import type { ChapterCouncilRow } from "./use-council-chapters";
import type { Notice } from "./use-failure-line";

const shell = vi.hoisted(() => ({ name: "" }));
vi.mock("./shell-look", () => ({
  useShellLook: () => ({ chapter: { name: shell.name } }),
}));

const KEY = needsYouKeys.chapter("space-1");
const NOW = new Date("2026-12-24T12:00:00");
const ASKED = "2026-12-23T12:00:00";
const officer = {
  name: "Morgan Ellis",
  title: "President",
  school_email: "morgan@northfield.edu",
};
const invite: CouncilWaiting = {
  kind: "council",
  linkId: "link-1",
  askedAt: ASKED,
  askedBy: { name: "Jordan Reyes", title: null, school_email: null },
  councilName: "Interfraternity Council",
  recruits: true,
};
const request: CouncilWaiting = {
  kind: "council-request",
  linkId: "link-2",
  askedAt: ASKED,
  askedBy: officer,
  chapterName: "Phi Gamma Delta",
};

const patch = vi.fn();
let said: Notice[] = [];

function setup(waiting: CouncilWaiting) {
  shell.name =
    waiting.kind === "council" ? "Phi Gamma Delta" : "Interfraternity Council";
  const queryClient = createTestQueryClient();
  queryClient.setQueryData<NeedsYouRead>(KEY, {
    asks: [],
    council_jobs: null,
    council_invites: [
      {
        link_id: "link-1",
        council_name: "Interfraternity Council",
        recruits: true,
        asked_by: null,
        created_at: ASKED,
      },
    ],
    council_requests: [
      {
        link_id: "link-2",
        chapter_name: "Phi Gamma Delta",
        asked_by: officer,
        created_at: ASKED,
      },
    ],
    reminders: [],
    bid_vote: null,
    billing: null,
  });
  const { result } = renderHook(
    () => useCouncilAnswer((notice) => void said.push(notice)),
    {
      wrapper: createHookWrapper({
        client: { PATCH: patch },
        queryClient,
        chapterId: "space-1",
      }),
    },
  );
  act(() => result.current.open(waiting));
  return {
    queryClient,
    hook: () => result.current,
    waiting: () => {
      const read = queryClient.getQueryData<NeedsYouRead>(KEY)!;
      return [...read.council_invites, ...read.council_requests].map(
        (link) => link.link_id,
      );
    },
  };
}

beforeEach(() => {
  said = [];
  patch.mockReset().mockResolvedValue({ data: {} });
});

describe("councilQuestion (#8916)", () => {
  it("asks a chapter with who invited it and what the council will see", () => {
    expect(councilQuestion(invite, NOW)).toMatchObject({
      name: "Interfraternity Council",
      title: "Join Interfraternity Council?",
      line: "Invited December 23 by Jordan Reyes",
      sees: COUNCIL_INVITE_WORDS.sees(true),
      asker: null,
      accept: "Join",
    });
  });

  it("asks a council with who is asking", () => {
    expect(councilQuestion(request, NOW)).toMatchObject({
      name: "Phi Gamma Delta",
      title: "Let Phi Gamma Delta join?",
      line: "Asked December 23",
      asker: {
        name: "Morgan Ellis",
        detail: "President · morgan@northfield.edu",
      },
      accept: "Accept",
    });
  });

  it("names nobody once whoever asked is gone", () => {
    expect(councilQuestion({ ...invite, askedBy: null }, NOW).line).toBe(
      "Invited December 23",
    );
    expect(councilQuestion({ ...request, askedBy: null }, NOW).asker).toBe(
      null,
    );
  });
});

describe("councilChapterWaiting", () => {
  const link = (proposed_by_side: "chapter" | "council") =>
    ({
      link: { proposed_by_side, created_at: ASKED, asked_by: officer },
    }) as unknown as Parameters<typeof councilChapterWaiting>[0];

  it("says who asked and when, and only when for an invite", () => {
    expect(councilChapterWaiting(link("chapter"), NOW)).toEqual({
      who: "Morgan Ellis, President · morgan@northfield.edu",
      day: "Asked December 23",
    });
    expect(councilChapterWaiting(link("council"), NOW)).toEqual({
      who: null,
      day: "Invited December 23",
    });
  });
});

describe("useCouncilAnswer (#8875, #8916)", () => {
  it.each([
    [
      "an invite accepted",
      invite,
      "accepted",
      "/v1/chapter/affiliations/councils/{linkId}",
      "Phi Gamma Delta joined Interfraternity Council",
    ],
    [
      "an invite declined",
      invite,
      "declined",
      "/v1/chapter/affiliations/councils/{linkId}",
      COUNCIL_INVITE_WORDS.declined,
    ],
    [
      "a request accepted",
      request,
      "accepted",
      "/v1/council/chapters/{linkId}",
      "Phi Gamma Delta joined Interfraternity Council",
    ],
    [
      "a request declined",
      request,
      "declined",
      "/v1/council/chapters/{linkId}",
      COUNCIL_REQUEST_WORDS.declined,
    ],
  ] as const)(
    "sends %s, takes the row off and says so",
    async (_what, waiting, status, path, line) => {
      const { hook, waiting: left } = setup(waiting);
      act(() => hook().answer(status));
      expect(hook().asking).toBeNull();
      await waitFor(() => expect(said).toEqual([{ line }]));
      expect(patch).toHaveBeenCalledWith(path, {
        params: { path: { linkId: waiting.linkId } },
        body: { status },
      });
      expect(left()).not.toContain(waiting.linkId);
      expect(left()).toHaveLength(1);
    },
  );

  it("leaves it waiting when it is only closed", () => {
    const { hook, waiting } = setup(invite);
    act(() => hook().close());
    expect(hook().asking).toBeNull();
    expect(patch).not.toHaveBeenCalled();
    expect(waiting()).toHaveLength(2);
  });

  it("refreshes the page that lists the links, and leaves Needs you alone while another write is out", async () => {
    const { queryClient, hook } = setup(invite);
    const refreshed = vi.spyOn(queryClient, "invalidateQueries");
    // Another row's write, still on its way.
    void queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: ["needs-you-write", "hide"],
        mutationFn: () => new Promise<void>(() => {}),
      })
      .execute(undefined);
    act(() => hook().answer("accepted"));
    await waitFor(() => expect(said).toHaveLength(1));
    expect(refreshed.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([
      ["council-officers", "space-1", "matches"],
      ["council-officers", "space-1", "mine"],
      ["chapter-affiliations", "space-1"],
    ]);
  });

  it("empties the council's Officers list, so a new chapter's are read (#8921)", async () => {
    const { queryClient, hook } = setup(request);
    const list = ["council-officers", "space-1", "list"];
    queryClient.setQueryData(list, []);
    act(() => hook().answer("accepted"));
    await waitFor(() => expect(said).toHaveLength(1));
    expect(queryClient.getQueryData(list)).toBeUndefined();
  });

  it("holds each link's row until its own answer is in, and answers it once", async () => {
    const landed: (() => void)[] = [];
    patch.mockImplementation(
      () => new Promise((resolve) => landed.push(() => resolve({ data: {} }))),
    );
    const { hook } = setup(invite);
    act(() => hook().answer("accepted"));
    act(() => hook().open({ ...invite, linkId: "link-3" }));
    act(() => hook().answer("declined"));
    act(() => hook().open(invite));
    act(() => hook().answer("declined"));
    await waitFor(() => expect(landed).toHaveLength(2));
    expect(hook().isAnswering("link-1")).toBe(true);
    expect(hook().isAnswering("link-3")).toBe(true);
    await act(async () => landed[1]!());
    await waitFor(() => expect(hook().isAnswering("link-3")).toBe(false));
    expect(hook().isAnswering("link-1")).toBe(true);
    await act(async () => landed[0]!());
    await waitFor(() => expect(hook().isAnswering("link-1")).toBe(false));
    expect(patch).toHaveBeenCalledTimes(2);
  });

  it("brings the row back when the answer didn't save", async () => {
    patch.mockResolvedValue({ error: { statusCode: 500 } });
    const { hook, waiting } = setup(request);
    act(() => hook().answer("accepted"));
    await waitFor(() => expect(said).toHaveLength(1));
    expect(said[0]).toMatchObject({
      line: CHANNELS_HOME_WORDS.failed,
      failed: true,
    });
    expect(waiting()).toHaveLength(2);
  });
});

describe("useCouncilAsk (#8916)", () => {
  const row = {
    council: {
      id: "council-1",
      name: "Interfraternity Council",
      school_id: "school-1",
      recruits: true,
    },
    offered: false,
    link: null,
  } as unknown as ChapterCouncilRow;
  const post = vi.fn();
  const tell = vi.fn();
  let mine: { school: { id: string } }[] = [];

  async function ask() {
    const { result } = renderHook(
      () =>
        useCouncilAsk({
          enabled: true,
          run: async (_key, step) => void (await step()),
          tell,
        }),
      {
        wrapper: createHookWrapper({
          client: { GET: vi.fn(async () => ({ data: mine })), POST: post },
          chapterId: "space-1",
        }),
      },
    );
    act(() => result.current.open(row));
    return result;
  }
  const asked = () =>
    post.mock.calls.filter(([path]) =>
      String(path).startsWith("/v1/chapter/affiliations"),
    );

  beforeEach(() => {
    mine = [{ school: { id: "school-1" } }];
    tell.mockReset();
    post.mockReset().mockResolvedValue({ data: {} });
  });

  it("asks an officer with a confirmed school email once, then sends it", async () => {
    const hook = await ask();
    await waitFor(() => expect(hook.current.asking?.needsEmail).toBe(false));
    expect(hook.current.asking).toMatchObject({
      title: "Ask to join Interfraternity Council?",
      line: COUNCIL_ASK_WORDS.sees(true),
    });
    expect(post).not.toHaveBeenCalled();
    await act(async () => hook.current.ask());
    expect(asked()).toHaveLength(1);
    expect(tell).toHaveBeenCalledWith(COUNCIL_ASK_WORDS.asked);
    expect(hook.current.asking).toBeNull();
  });

  it("takes the email and its code first, and the ask goes with the code", async () => {
    mine = [];
    post.mockImplementation(async (path: string) =>
      path.includes("/schools")
        ? { data: { email: "morgan@northfield.edu", resend_after_seconds: 60 } }
        : { data: {} },
    );
    const hook = await ask();
    await waitFor(() => expect(hook.current.asking?.needsEmail).toBe(true));
    act(() => hook.current.form.setEmail("morgan@northfield.edu"));
    await act(async () => hook.current.form.main.press());
    expect(hook.current.form.sentTo).toBe("morgan@northfield.edu");
    expect(asked()).toHaveLength(0);
    await act(async () => hook.current.form.check("123456"));
    await waitFor(() => expect(asked()).toHaveLength(1));
    expect(hook.current.asking).toBeNull();
  });

  it("says the chapter joined when the council had already invited it", async () => {
    shell.name = "Phi Gamma Delta";
    post.mockResolvedValue({ data: { status: "accepted" } });
    const hook = await ask();
    await waitFor(() => expect(hook.current.asking?.needsEmail).toBe(false));
    await act(async () => hook.current.ask());
    expect(tell).toHaveBeenCalledWith(
      "Phi Gamma Delta joined Interfraternity Council",
    );
  });

  it("sends nothing when it is closed while the code is being checked", async () => {
    mine = [];
    let checked = () => {};
    post.mockImplementation((path: string) =>
      path.endsWith("/confirm")
        ? new Promise((resolve) => {
            checked = () => resolve({ data: {} });
          })
        : Promise.resolve({
            data: { email: "morgan@northfield.edu", resend_after_seconds: 60 },
          }),
    );
    const hook = await ask();
    await waitFor(() => expect(hook.current.asking?.needsEmail).toBe(true));
    act(() => hook.current.form.setEmail("morgan@northfield.edu"));
    await act(async () => hook.current.form.main.press());
    act(() => hook.current.form.check("123456"));
    await waitFor(() => expect(hook.current.form.checking).toBe(true));
    act(() => hook.current.close());
    await act(async () => checked());
    await waitFor(() => expect(hook.current.form.checking).toBe(false));
    expect(asked()).toHaveLength(0);
    expect(tell).not.toHaveBeenCalled();
  });

  it("turns to the email when the server says it isn't confirmed after all", async () => {
    post.mockResolvedValue({
      error: { code: AFFILIATION_SCHOOL_UNVERIFIED_CODE, message: "No" },
    });
    const hook = await ask();
    await waitFor(() => expect(hook.current.asking?.needsEmail).toBe(false));
    await act(async () => hook.current.ask());
    await waitFor(() => expect(hook.current.asking?.needsEmail).toBe(true));
    expect(tell).not.toHaveBeenCalled();
  });
});
