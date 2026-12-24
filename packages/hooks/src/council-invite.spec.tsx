import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHANNELS_HOME_WORDS, COUNCIL_INVITE_WORDS } from "@repo/validation";
import { useCouncilInvite } from "./council-invite";
import {
  needsYouKeys,
  type NeedsYouCouncilRow,
  type NeedsYouRead,
} from "./needs-you";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import type { Notice } from "./use-failure-line";

vi.mock("./shell-look", () => ({
  useShellLook: () => ({ chapter: { name: "Phi Gamma Delta" } }),
}));

const KEY = needsYouKeys.chapter("chapter-1");
const row: NeedsYouCouncilRow = {
  kind: "council",
  key: "council:link-1",
  linkId: "link-1",
  councilName: "Interfraternity Council",
  recruits: true,
  title: "Interfraternity Council",
  detail: COUNCIL_INVITE_WORDS.row,
  day: null,
};

const patch = vi.fn();
let said: Notice[] = [];

function setup() {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData<NeedsYouRead>(KEY, {
    asks: [],
    council_jobs: null,
    council_invites: [
      {
        link_id: "link-1",
        council_name: "Interfraternity Council",
        recruits: true,
        created_at: "2026-12-21T12:00:00.000Z",
      },
    ],
    reminders: [],
    bid_vote: null,
    billing: null,
  });
  const { result } = renderHook(
    () => useCouncilInvite((notice) => void said.push(notice)),
    {
      wrapper: createHookWrapper({
        client: { PATCH: patch },
        queryClient,
        chapterId: "chapter-1",
      }),
    },
  );
  act(() => result.current.open(row));
  return {
    queryClient,
    invite: () => result.current,
    waiting: () =>
      queryClient.getQueryData<NeedsYouRead>(KEY)!.council_invites.length,
  };
}

beforeEach(() => {
  said = [];
  patch.mockReset().mockResolvedValue({ data: {} });
});

describe("useCouncilInvite (#8875)", () => {
  it("asks with the council's name and what it will see", () => {
    const { invite } = setup();
    expect(invite().asking).toEqual({
      title: "Join Interfraternity Council?",
      line: COUNCIL_INVITE_WORDS.sees(true),
    });
    act(() => invite().open({ ...row, recruits: false }));
    expect(invite().asking?.line).toBe(COUNCIL_INVITE_WORDS.sees(false));
  });

  it.each([
    ["accepted", "Phi Gamma Delta joined Interfraternity Council"],
    ["declined", "Invite declined"],
  ] as const)(
    "sends %s, takes the row off and says so",
    async (answer, line) => {
      const { invite, waiting } = setup();
      act(() => invite().answer(answer));
      expect(invite().asking).toBeNull();
      await waitFor(() => expect(said).toEqual([{ line }]));
      expect(patch).toHaveBeenCalledWith(
        "/v1/chapter/affiliations/councils/{linkId}",
        { params: { path: { linkId: "link-1" } }, body: { status: answer } },
      );
      expect(waiting()).toBe(0);
    },
  );

  it("leaves the invite waiting when it is only closed", () => {
    const { invite, waiting } = setup();
    act(() => invite().close());
    expect(invite().asking).toBeNull();
    expect(patch).not.toHaveBeenCalled();
    expect(waiting()).toBe(1);
  });

  it("refreshes Settings' councils, and leaves Needs you alone while another write is out", async () => {
    const { queryClient, invite } = setup();
    const refreshed = vi.spyOn(queryClient, "invalidateQueries");
    // Another row's write, still on its way.
    void queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: ["needs-you-write", "hide"],
        mutationFn: () => new Promise<void>(() => {}),
      })
      .execute(undefined);
    act(() => invite().answer("accepted"));
    await waitFor(() => expect(said).toHaveLength(1));
    expect(refreshed.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([
      ["chapter-affiliations", "chapter-1"],
    ]);
  });

  it("brings the row back when the answer didn't save", async () => {
    patch.mockResolvedValue({ error: { statusCode: 500 } });
    const { invite, waiting } = setup();
    act(() => invite().answer("accepted"));
    await waitFor(() => expect(said).toHaveLength(1));
    expect(said[0]).toMatchObject({
      line: CHANNELS_HOME_WORDS.failed,
      failed: true,
    });
    expect(waiting()).toBe(1);
  });
});
