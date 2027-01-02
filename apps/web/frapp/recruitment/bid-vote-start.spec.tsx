import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  rushBidVoteFixture,
  rushBidVoteNameFixture,
  rushCandidateFixture,
  rushStageFixture,
} from "@repo/hooks/rush-fixtures";
import type { RushBidVote } from "@repo/hooks/rush-bid-vote";
import { goBack, inShell, shown } from "@/tests/in-shell";
import { bidVoteAddress, PLACE_PATHS } from "../shell/pages";
import { BidVoteBanner, BidVoteLink } from "./bid-vote-start";

/**
 * The ways into a vote on bids from Recruitment (#7674): Bid ready's link,
 * the popover that starts one, Enter a result, and the row at the top.
 */

const state = vi.hoisted(() => ({
  offline: false,
  busy: false,
  start: vi.fn(),
  enterResults: vi.fn(),
}));
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks/use-rush-bid-vote", () => ({
  useRushBidVoteRunner: () => ({
    run: vi.fn(),
    start: state.start,
    enterResults: state.enterResults,
    busy: state.busy,
  }),
}));

const STAGES = [
  rushStageFixture("met", "Met", "met", 0),
  rushStageFixture("bid_ready", "Bid ready", "bid_ready", 1),
];
const ready = (id: string, name: string) =>
  rushCandidateFixture({ id, display_name: name, stage: "bid_ready" });
const READY = [ready("p1", "Owen Bradley"), ready("p2", "Nico Ferrara")];

/** The link as the board draws it, and the address it opens. */
function draw(over: Partial<Parameters<typeof BidVoteLink>[0]> = {}) {
  return inShell({
    at: PLACE_PATHS.recruitment,
    draw: ({ address }) =>
      address === PLACE_PATHS.recruitment ? (
        <BidVoteLink
          runs
          running={null}
          fetched
          candidates={READY}
          stages={STAGES}
          hold={null}
          {...over}
        />
      ) : null,
  });
}
const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  state.offline = false;
  state.busy = false;
  state.start.mockReset().mockResolvedValue({ id: "v1" });
  state.enterResults.mockReset().mockResolvedValue({ id: "v2" });
});

describe("Bid ready's link", () => {
  it.each([
    ["whoever doesn't run votes", { runs: false }],
    // The card over the page opens it.
    ["anyone while a vote is running", { running: rushBidVoteFixture() }],
  ])("is nothing for %s", (_who, over) => {
    draw(over);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([
    ["nobody is Bid ready", { candidates: [] }, "Nobody is Bid ready"],
    ["the chapter can't change anything", { hold: "Plan ended" }, "Plan ended"],
  ])("is greyed while %s", async (_when, over, why) => {
    draw(over);
    const link = screen.getByRole("button", { name: "Start a vote" });
    expect(link).toHaveAccessibleDescription(why);
    await userEvent.click(link);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Before it is known whether a vote is running", () => {
  it("holds Start a vote until the first answer, even one that failed", () => {
    const { unmount } = draw({ fetched: false, running: undefined });
    const link = () => screen.getByRole("button", { name: "Start a vote" });
    expect(link()).toBeDisabled();
    unmount();
    draw({ running: undefined });
    expect(link()).toBeEnabled();
  });
});

describe("Start a vote", () => {
  it("starts one in the room, and opens it", async () => {
    draw();
    await press("Start a vote");
    await userEvent.click(screen.getByRole("radio", { name: "In the room" }));
    await press("Start");
    expect(state.start).toHaveBeenCalledWith({ mode: "room" });
    expect(shown().address).toBe(bidVoteAddress("v1"));
  });

  it("leaves the board without its question once a vote has started", async () => {
    draw();
    await press("Start a vote");
    await press("Start");
    expect(shown().address).toBe(bidVoteAddress("v1"));
    await goBack();
    expect(shown().address).toBe(PLACE_PATHS.recruitment);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks nothing again once a vote somebody else ran is over", async () => {
    const vote = rushBidVoteFixture();
    let running: RushBidVote | null = null;
    const Board = () => {
      const [, again] = useState(0);
      return (
        <>
          <button
            onClick={() => {
              running = running ? null : vote;
              again((count) => count + 1);
            }}
          >
            The vote moves on
          </button>
          <BidVoteLink
            runs
            running={running}
            fetched
            candidates={READY}
            stages={STAGES}
            hold={null}
          />
        </>
      );
    };
    inShell({ at: PLACE_PATHS.recruitment, draw: () => <Board /> });
    await press("Start a vote");
    const turn = screen.getByText("The vote moves on");
    fireEvent.click(turn);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(turn);
    expect(screen.getByRole("button", { name: "Start a vote" })).toBeEnabled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers one open until tomorrow at 8:00 PM", async () => {
    draw();
    await press("Start a vote");
    expect(
      screen.getByRole("button", { name: /Tomorrow at 8:00 PM/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Open until" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await press("Start");
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(20, 0, 0, 0);
    expect(state.start).toHaveBeenCalledWith({
      mode: "until",
      closes_at: tomorrow.toISOString(),
    });
  });

  it("picks Open until when its time is pressed", async () => {
    draw();
    await press("Start a vote");
    await userEvent.click(screen.getByRole("radio", { name: "In the room" }));
    await press(/Tomorrow at 8:00 PM/);
    expect(screen.getByLabelText("Date")).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: "Open until", hidden: true }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("stays where it is when the vote didn't start", async () => {
    state.start.mockResolvedValue(null);
    draw();
    await press("Start a vote");
    await press("Start");
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
  });
});

describe("Enter a result", () => {
  const open = async () => {
    draw();
    await press("Start a vote");
    await press("Enter a result");
    return screen.findByRole("dialog", { name: "Enter a result" });
  };

  it("has nothing picked, and Save waits for one", async () => {
    const dialog = await open();
    expect(within(dialog).queryByRole("radio", { checked: true })).toBeNull();
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect(save).toHaveAccessibleDescription("Pick a result");
    await userEvent.click(save);
    expect(state.enterResults).not.toHaveBeenCalled();
  });

  it("sends the ones picked alone, and stays on the board once they are saved", async () => {
    const dialog = await open();
    const nico = within(dialog).getByRole("radiogroup", {
      name: "Result for Nico Ferrara",
    });
    await userEvent.click(
      within(nico).getByRole("radio", { name: "Not passed" }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(state.enterResults).toHaveBeenCalledWith([
      { candidate_id: "p2", passed: false },
    ]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(shown().address).toBe(PLACE_PATHS.recruitment);
  });

  it("keeps what was picked when it didn't save", async () => {
    state.enterResults.mockResolvedValue(null);
    const dialog = await open();
    await userEvent.click(
      within(
        within(dialog).getByRole("radiogroup", {
          name: "Result for Owen Bradley",
        }),
      ).getByRole("radio", { name: "Passed" }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      within(dialog).getByRole("radio", { name: "Passed", checked: true }),
    ).toBeInTheDocument();
  });
});

describe("The card at the top of Recruitment", () => {
  const banner = (vote: RushBidVote) =>
    inShell({
      at: PLACE_PATHS.recruitment,
      draw: () => <BidVoteBanner vote={vote} />,
    }).container;

  it("says the vote is on, and opens it", async () => {
    expect(banner(rushBidVoteFixture())).toHaveTextContent(
      "Bid voteVoting now",
    );
    expect(screen.getByRole("link", { name: /^Bid vote/ })).toHaveAttribute(
      "href",
      bidVoteAddress("v1"),
    );
  });

  it("says how many names wait on the viewer, and when it closes", () => {
    expect(
      banner(
        rushBidVoteFixture({
          mode: "until",
          closes_at: new Date(Date.now() + 36e5).toISOString(),
          names: [
            rushBidVoteNameFixture(),
            rushBidVoteNameFixture({ id: "n2", viewer_answer: "no" }),
          ],
        }),
      ),
    ).toHaveTextContent(/1 left\. Closes /);
  });
});
