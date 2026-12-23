import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RUSH_BOARD_WORDS } from "@repo/hooks";
import {
  RUSH_BID_VOTE_NAME_AT as AT,
  rushBidVoteFixture,
  rushBidVoteNameFixture,
} from "@repo/hooks/rush-fixtures";
import type {
  RushBidVote,
  RushBidVoteName,
  RushBidVotePick,
} from "@repo/hooks/rush-bid-vote";
import { openedFrom } from "@/tests/opened-from";
import { BidVotePage } from "./bid-vote-page";

/**
 * The vote on bids' page (#7674): what each viewer sees of a vote in the
 * room, one that stays open and one that is over, and what each press does.
 * The model it draws is the real one (`rushBidVoteView`); its reads and
 * writes are here.
 */

const state = vi.hoisted(() => ({
  vote: null as unknown,
  /** What the page hook says when there is no vote to draw. */
  read: "ready" as "loading" | "missing" | "failed" | "ready",
  offline: false,
  busy: false,
  hold: null as string | null,
  rushOn: true,
  permissions: [] as string[],
  windowForm: "wide" as "wide" | "narrow" | "rail",
  /** The page's own width; `null` as jsdom has it, with no layout. */
  width: null as number | null,
  answer: vi.fn(),
  run: vi.fn(),
  tryAgain: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  closeAddress: vi.fn(),
  params: new URLSearchParams("vote=v1"),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
  usePathname: () => "/rush",
  useSearchParams: () => state.params,
}));
vi.mock("@/lib/address/address", () => ({
  closeAddress: (names: unknown) => state.closeAddress(names),
}));
vi.mock("../shell/use-window-form", () => ({
  useWindowForm: () => state.windowForm,
  useWholeWindowForm: () => state.windowForm,
}));
vi.mock("../ui/element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: state.width }),
}));
vi.mock("../chat/chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: (key: string) => key === "rush" && state.rushOn,
    retry: vi.fn(),
  }),
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentChapter: () => ({ data: { org_archetype: "ifc" } }),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-rush-bid-vote", async () => {
  const { useState } = await import("react");
  const { pickBidVoteName, rushBidVoteView } =
    await import("@repo/hooks/rush-bid-vote");
  return {
    useRushBidVotePage: ({
      voteId,
      bigScreen,
    }: {
      voteId: string | null;
      bigScreen: boolean;
    }) => {
      const [pick, setPick] = useState<RushBidVotePick | null>(null);
      const vote = voteId ? (state.vote as RushBidVote | null) : null;
      return {
        state: state.read,
        view: vote
          ? rushBidVoteView(vote, {
              now: new Date("2026-11-05T02:00:00Z"),
              viewerId: "me",
              pick,
              offline: state.offline,
              busy: state.busy,
              bigScreen,
            })
          : null,
        answer: state.answer,
        run: state.run,
        look: (nameId: string) =>
          vote && setPick(pickBidVoteName(vote, nameId)),
        tryAgain: state.tryAgain,
      };
    },
    useRushBidVoteNames: () => ({
      tabs: [
        {
          answer: "yes",
          label: "Yes 2",
          people: [
            { user_id: "u1", display_name: "Finn Gallagher" },
            { user_id: "u2", display_name: "Cole Hartman" },
          ],
        },
        { answer: "no", label: "No 0", people: [] },
      ],
      failed: false,
      tryAgain: vi.fn(),
    }),
  };
});

const COUNTS = { yes_count: 39, no_count: 4, abstain_count: 1 };

const owen = (over: Partial<RushBidVoteName> = {}) =>
  rushBidVoteNameFixture(over);
const nico = (over: Partial<RushBidVoteName> = {}) =>
  rushBidVoteNameFixture({
    id: "n2",
    candidate_id: "p2",
    position: 2,
    display_name: "Nico Ferrara",
    ...over,
  });

const inRoom = (over: Partial<RushBidVote> = {}) =>
  rushBidVoteFixture({ names: [owen(), nico(AT.waiting)], ...over });
const forADay = (over: Partial<RushBidVote> = {}) =>
  rushBidVoteFixture({
    mode: "until",
    closes_at: "2026-11-06T01:00:00Z",
    names: [owen(), nico()],
    ...over,
  });

const draw = (vote: RushBidVote | null) => {
  state.vote = vote;
  return render(<BidVotePage voteId="v1" />);
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const noButton = (name: string | RegExp) =>
  expect(screen.queryByRole("button", { name })).toBeNull();
const answers = (name: string) =>
  within(screen.getByRole("group", { name: `Your vote on ${name}` }))
    .getAllByRole("button")
    .map((pill) => pill.textContent);
const press = (name: string | RegExp) => userEvent.click(button(name));

beforeEach(() => {
  cleanup();
  Object.assign(state, {
    read: "ready",
    offline: false,
    busy: false,
    hold: null,
    rushOn: true,
    permissions: ["members:view", "rush:view"],
    windowForm: "wide",
    width: null,
    params: new URLSearchParams("vote=v1"),
  });
  for (const fn of [
    state.answer,
    state.run,
    state.tryAgain,
    state.push,
    state.replace,
    state.closeAddress,
  ]) {
    fn.mockReset();
  }
});

describe("A vote in the room", () => {
  it("shows a voter the name, its turnout and the three answers", async () => {
    draw(inRoom({ names: [owen({ voted: 31 }), nico(AT.waiting)] }));
    expect(
      screen.getByRole("heading", { level: 2, name: "Owen Bradley" }),
    ).toBeInTheDocument();
    expect(screen.getByText("67% to pass")).toBeInTheDocument();
    expect(screen.getByText("Anonymous")).toBeInTheDocument();
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
    expect(screen.getByText("31 of 47 have voted")).toBeInTheDocument();
    expect(answers("Owen Bradley")).toEqual(["Yes", "No", "Abstain"]);
    for (const control of ["Close voting", "Skip", "End the vote"]) {
      noButton(control);
    }

    await press("Yes");
    expect(state.answer).toHaveBeenCalledWith(
      expect.objectContaining({ nameId: "n1", round: 1 }),
      "yes",
    );
  });

  it("keeps a runner's own answers off a page the room is looking at", () => {
    const vote = inRoom({ viewer_runs: true });
    const { unmount } = draw(vote);
    expect(screen.queryByRole("group", { name: /^Your vote/ })).toBeNull();
    expect(button("Close voting")).toBeInTheDocument();
    unmount();

    state.windowForm = "narrow";
    draw(vote);
    expect(answers("Owen Bradley")).toEqual(["Yes", "No", "Abstain"]);
    expect(button("Close voting")).toBeInTheDocument();
  });

  it("gives a runner who doesn't vote no answers at any width", () => {
    state.windowForm = "narrow";
    draw(
      inRoom({
        viewer_runs: true,
        names: [owen({ viewer_can_answer: false })],
      }),
    );
    expect(screen.queryByRole("group", { name: /^Your vote/ })).toBeNull();
  });

  it("holds Close voting until the quorum, and says it", async () => {
    draw(inRoom({ viewer_runs: true }));
    const close = button("Close voting");
    expect(close).toHaveAccessibleDescription("Quorum is 24 members");
    await userEvent.click(close);
    expect(state.run).not.toHaveBeenCalled();
    cleanup();

    draw(
      inRoom({
        viewer_runs: true,
        names: [owen({ voted: 24 }), nico(AT.waiting)],
      }),
    );
    await press("Close voting");
    expect(state.run).toHaveBeenCalledWith({ do: "close", nameId: "n1" });
  });

  it("goes on to the next name, and hides the count again there", async () => {
    const passed = owen({ ...AT.closed, ...COUNTS });
    const { rerender } = draw(
      inRoom({ viewer_runs: true, names: [passed, nico(AT.waiting)] }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Passed");
    const count = /39 yes, 4 no, 1 abstained/;
    expect(screen.queryByText(count)).toBeNull();
    await press("Show the count");
    expect(screen.getByText(count)).toBeInTheDocument();
    await press("Next, Nico Ferrara");
    expect(state.run).toHaveBeenCalledWith({ do: "open", nameId: "n2" });

    state.vote = inRoom({
      viewer_runs: true,
      names: [
        passed,
        nico({ ...AT.closed, ...COUNTS, closed_at: "2026-11-05T01:20:00Z" }),
      ],
    });
    rerender(<BidVotePage voteId="v1" />);
    expect(
      screen.getByRole("heading", { level: 2, name: "Nico Ferrara" }),
    ).toBeInTheDocument();
    expect(button("Show the count")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(count)).toBeNull();
  });

  it("tells a voter what came of a name, and never the count", () => {
    draw(inRoom({ names: [owen(AT.closed), nico(AT.waiting)] }));
    expect(screen.getByRole("status")).toHaveTextContent("Passed");
    noButton("Show the count");
    noButton(/^Next/);
  });

  it("draws who gave each answer once every member may see it", async () => {
    draw(
      inRoom({
        names: [
          owen({
            ...AT.closed,
            ...COUNTS,
            names_seen_by: "everyone",
            viewer_sees_names: true,
          }),
          nico(AT.waiting),
        ],
      }),
    );
    expect(screen.getByText("Everyone sees who voted")).toBeInTheDocument();
    expect(screen.getByText("Finn Gallagher")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "No 0" }));
    expect(screen.getByText("Nobody")).toBeInTheDocument();
  });

  it("keeps names only the runner may see behind the lock", async () => {
    draw(
      inRoom({
        viewer_runs: true,
        names: [
          owen({
            ...AT.closed,
            ...COUNTS,
            names_seen_by: "runner",
            viewer_sees_names: true,
          }),
          nico(AT.waiting),
        ],
      }),
    );
    expect(screen.queryByText("Finn Gallagher")).toBeNull();
    await press("Show who voted");
    expect(screen.getByText("Finn Gallagher")).toBeInTheDocument();
  });

  it("lists the names beside the stage, and opens one passed over", async () => {
    draw(
      inRoom({
        viewer_runs: true,
        names: [owen({ ...AT.waiting, status: "skipped" }), nico(AT.closed)],
      }),
    );
    const list = screen.getByRole("list");
    expect(
      within(list)
        .getAllByRole("button")
        .map((name) => name.getAttribute("aria-label")),
    ).toEqual(["Owen Bradley, Skipped", "Nico Ferrara, Passed"]);
    expect(button("Nico Ferrara, Passed")).toHaveAttribute(
      "aria-current",
      "true",
    );
    await press("Owen Bradley, Skipped");
    await press("Open voting");
    expect(state.run).toHaveBeenCalledWith({ do: "open", nameId: "n1" });
  });

  it("asks once before a vote ends with names it hasn't settled", async () => {
    draw(inRoom({ viewer_runs: true }));
    await press("End the vote");
    expect(state.run).not.toHaveBeenCalled();
    let dialog = screen.getByRole("dialog", { name: "End the vote?" });
    expect(dialog).toHaveTextContent("2 names end without a result.");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );
    expect(state.run).not.toHaveBeenCalled();

    await press("End the vote");
    dialog = screen.getByRole("dialog", { name: "End the vote?" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "End the vote" }),
    );
    expect(state.run.mock.calls).toEqual([[{ do: "end", voteId: "v1" }]]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("records none of its presses with a prospect's name", () => {
    draw(
      inRoom({
        viewer_runs: true,
        names: [owen(AT.closed), nico(AT.waiting)],
      }),
    );
    for (const control of screen.getAllByRole("button")) {
      const recorded = [...control.attributes]
        .filter(({ name }) => name.startsWith("data-ph"))
        .map(({ value }) => value)
        .join(" ");
      expect(recorded).not.toMatch(/Owen|Nico/);
    }
  });

  it("holds a runner's controls offline, with the reason", () => {
    state.offline = true;
    draw(inRoom({ viewer_runs: true }));
    for (const control of ["Close voting", "Skip", "End the vote"]) {
      expect(button(control)).toHaveAccessibleDescription("You're offline");
    }
  });

  it("puts the names under the stage, then the header's action behind its menu, as it narrows", async () => {
    const vote = inRoom({ viewer_runs: true });
    const follows = () =>
      Boolean(
        screen
          .getByRole("heading", { level: 2, name: "Owen Bradley" })
          .compareDocumentPosition(screen.getByRole("list")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    const { rerender } = draw(vote);
    expect(follows()).toBe(false);

    state.windowForm = "rail";
    state.width = 390;
    rerender(<BidVotePage voteId="v1" />);
    expect(follows()).toBe(true);
    // The rules leave the header, whose title says the place.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Bid vote · 1 of 2",
    );
    noButton("End the vote");
    await press(/^More/);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "End the vote" }),
    );
    expect(
      screen.getByRole("dialog", { name: "End the vote?" }),
    ).toBeInTheDocument();
  });
});

describe("A vote that stays open", () => {
  it("is a list, with the answers on each name and what is left in the title", async () => {
    draw(forADay({ names: [owen({ viewer_answer: "yes" }), nico()] }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Bid vote · 1 left",
    );
    expect(screen.getByText(/^Until /)).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("button", { pressed: true })
        .map((pill) => pill.textContent),
    ).toEqual(["Yes"]);
    await userEvent.click(
      within(
        screen.getByRole("group", { name: "Your vote on Nico Ferrara" }),
      ).getByRole("button", { name: "Abstain" }),
    );
    expect(state.answer).toHaveBeenCalledWith(
      expect.objectContaining({ nameId: "n2" }),
      "abstain",
    );
    noButton("Close voting");
  });

  it("leaves Abstain out where members can't", () => {
    draw(forADay({ names: [owen({ can_abstain: false }), nico()] }));
    expect(answers("Owen Bradley")).toEqual(["Yes", "No"]);
    expect(answers("Nico Ferrara")).toEqual(["Yes", "No", "Abstain"]);
  });

  it("closes from the header, asking first", async () => {
    draw(forADay({ viewer_runs: true }));
    // Each member's own page, so a runner answers here at any width.
    expect(answers("Owen Bradley")).toEqual(["Yes", "No", "Abstain"]);
    await press("Close voting");
    const dialog = screen.getByRole("dialog", { name: "Close voting?" });
    expect(dialog).toHaveTextContent("Voting closes on 2 names now.");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Close voting" }),
    );
    expect(state.run.mock.calls).toEqual([[{ do: "closeDay", voteId: "v1" }]]);
  });

  it("offers another day, or an end, where too few voted", async () => {
    draw(
      forADay({
        viewer_runs: true,
        names: [
          owen({ ...AT.short, voted: 12 }),
          nico({ ...AT.closed, ...COUNTS }),
        ],
      }),
    );
    expect(screen.getByText("12 of 47 voted")).toBeInTheDocument();
    await press("Keep open another day");
    expect(state.run).toHaveBeenCalledWith({ do: "extend", voteId: "v1" });
    await press("End without a result");
    expect(
      screen.getByRole("dialog", { name: "End the vote?" }),
    ).toHaveTextContent("Owen Bradley ends without a result.");
  });

  it("draws one name as the room does, rules and all", () => {
    draw(forADay({ names: [owen()] }));
    expect(
      screen.getByRole("heading", { level: 2, name: "Owen Bradley" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Until /)).toBeInTheDocument();
    expect(answers("Owen Bradley")).toEqual(["Yes", "No", "Abstain"]);
  });
});

describe("A vote that is over", () => {
  const over = (runs: boolean) =>
    inRoom({
      status: "ended",
      viewer_runs: runs,
      names: [
        owen({ ...AT.closed, ...(runs ? COUNTS : {}) }),
        nico({ ...AT.closed, result: "not_passed", ...(runs ? COUNTS : {}) }),
      ],
    });

  it("lists what came of each name", () => {
    draw(over(false));
    expect(
      screen.getAllByRole("listitem").map((row) => row.textContent),
    ).toEqual([
      expect.stringContaining("Passed"),
      expect.stringContaining("Not passed"),
    ]);
    noButton("Show the count");
  });

  it("shows a runner every count at once, when they ask", async () => {
    draw(over(true));
    expect(screen.queryByText(/39 yes/)).toBeNull();
    await press("Show the count");
    expect(screen.getAllByText("39 yes, 4 no, 1 abstained")).toHaveLength(2);
  });

  it("opens who voted from a name's row", async () => {
    draw(
      inRoom({
        status: "ended",
        names: [
          owen({
            ...AT.closed,
            ...COUNTS,
            names_seen_by: "everyone",
            viewer_sees_names: true,
          }),
          nico(AT.closed),
        ],
      }),
    );
    expect(screen.queryByText("Finn Gallagher")).toBeNull();
    await press("Who voted");
    expect(screen.getByText("Finn Gallagher")).toBeInTheDocument();
  });
});

describe("The page without a vote to draw", () => {
  it("says one that is gone, one that didn't load, and Recruitment turned off", async () => {
    state.read = "missing";
    const { rerender } = draw(null);
    expect(screen.getByText("This vote isn't available")).toBeInTheDocument();

    state.read = "failed";
    rerender(<BidVotePage voteId="v1" />);
    expect(screen.getByText("Couldn't load the vote")).toBeInTheDocument();
    await press("Try again");
    expect(state.tryAgain).toHaveBeenCalledTimes(1);

    state.rushOn = false;
    state.vote = inRoom();
    rerender(<BidVotePage voteId="v1" />);
    expect(screen.queryByText("Owen Bradley")).toBeNull();
    expect(screen.getByText(RUSH_BOARD_WORDS.off("Rush"))).toBeInTheDocument();
  });
});

describe("The way back", () => {
  const back = () => screen.getByRole("button", { name: /^Back/ });

  it("goes to Recruitment, whose page it is under", async () => {
    draw(inRoom());
    expect(back()).toHaveAccessibleName("Back to Rush");
    await userEvent.click(back());
    expect(state.closeAddress).toHaveBeenCalledWith(["vote"]);
  });

  it("goes to Chat for a voter Recruitment is shut to", async () => {
    state.permissions = ["members:view"];
    draw(inRoom());
    expect(back()).toHaveAccessibleName("Back to Chat");
    await userEvent.click(back());
    expect(state.push).toHaveBeenCalledWith("/chat");
    expect(state.closeAddress).not.toHaveBeenCalled();
  });

  it("goes to the page that opened it", async () => {
    openedFrom("vote=v1", "/chat?channel=c1");
    draw(inRoom());
    await userEvent.click(back());
    expect(state.replace).toHaveBeenCalledWith("/chat?channel=c1");
  });
});
