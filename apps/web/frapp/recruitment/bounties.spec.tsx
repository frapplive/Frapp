import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RUSH_BOUNTY_WORDS } from "@repo/validation";
import type { RushBountyBoard } from "@repo/hooks";
import { RecruitmentBounties } from "./bounties";

const state = vi.hoisted(() => ({
  board: undefined as unknown,
  take: vi.fn(),
  confirm: vi.fn(),
  post: vi.fn(),
  turnIn: vi.fn(),
  sendBack: vi.fn(),
  giveBack: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks", async (importOriginal) => {
  const idle = () => ({ mutate: vi.fn(), isPending: false });
  return {
    ...(await importOriginal<object>()),
    useRushBountyBoard: () => ({ data: state.board, isError: false }),
    useTakeRushBounty: () => ({ mutate: state.take, isPending: false }),
    useConfirmRushBounty: () => ({ mutate: state.confirm, isPending: false }),
    useGiveBackRushBounty: () => ({ mutate: state.giveBack, isPending: false }),
    useEndRushBounty: idle,
    usePostRushBounty: () => ({ mutate: state.post, isPending: false }),
    useChangeRushBounty: idle,
    useTurnInRushBounty: () => ({ mutate: state.turnIn, isPending: false }),
    useSendBackRushBounty: () => ({ mutate: state.sendBack, isPending: false }),
  };
});

const claim = (over: Partial<RushBountyBoard["to_check"][number]> = {}) => ({
  id: "c-1",
  bounty_id: "b-1",
  bounty_title: "Bring a prospect to the cookout",
  points: 100,
  status: "turned_in" as const,
  member_id: "m-2",
  member_name: "Riley Stanton",
  proof_note: "Brought Casey",
  prospect_id: null,
  prospect_name: null,
  turned_in_at: "2026-12-09T20:00:00.000Z",
  sent_back_reason: null,
  confirmed_at: null,
  can_decide: true,
  ...over,
});

const board = (over: Partial<RushBountyBoard> = {}): RushBountyBoard => ({
  season_started_at: "2026-12-01T12:00:00.000Z",
  can_run: false,
  can_earn: true,
  earned: 0,
  bounties: [
    {
      id: "b-1",
      title: "Bring a prospect to the cookout",
      details: null,
      points: 100,
      per_member: 3,
      seats: null,
      seats_left: null,
      needs_prospect: false,
      ends_on: null,
      open: true,
      taken_down: false,
      mine: 0,
      can_start: true,
      posted_by_name: "Jordan Pike",
    },
    {
      id: "b-2",
      title: "Work the tabling table",
      details: null,
      points: 80,
      per_member: null,
      seats: 3,
      seats_left: 1,
      needs_prospect: false,
      ends_on: null,
      open: true,
      taken_down: false,
      mine: 0,
      can_start: true,
      posted_by_name: "Jordan Pike",
    },
  ],
  mine: [],
  to_check: [],
  standings: [],
  ...over,
});

function draw(posting = false) {
  return render(
    <RecruitmentBounties
      term="Recruitment"
      candidates={[]}
      today="2026-12-10"
      writable
      hold={null}
      posting={posting}
      onPostingChange={vi.fn()}
    />,
  );
}

beforeEach(() => {
  state.board = undefined;
  for (const fn of [
    state.take,
    state.confirm,
    state.post,
    state.turnIn,
    state.sendBack,
    state.giveBack,
  ]) {
    fn.mockReset();
  }
});

describe("the bounty board on web (#9507)", () => {
  it("pins each open bounty to the board, with the step the member can take", async () => {
    state.board = board();
    draw();
    const quests = screen.getByRole("region", {
      name: RUSH_BOUNTY_WORDS.board,
    });
    expect(
      within(quests).getByText("Bring a prospect to the cookout"),
    ).toBeTruthy();
    expect(within(quests).getByText("Up to 3 times")).toBeTruthy();
    expect(within(quests).getByText("1 of 3 places left")).toBeTruthy();
    // No places: turned in straight away. Places: taken first.
    expect(
      within(quests).getByRole("button", { name: RUSH_BOUNTY_WORDS.turnIn }),
    ).toBeTruthy();
    await userEvent.click(
      within(quests).getByRole("button", { name: RUSH_BOUNTY_WORDS.take }),
    );
    expect(state.take).toHaveBeenCalledWith("b-2", expect.anything());
    // A member who doesn't run bounties has nothing to check.
    expect(screen.queryByText(RUSH_BOUNTY_WORDS.toCheck)).toBeNull();
  });

  it("shows a key holder what waits, and lets them confirm someone else's", async () => {
    state.board = board({
      can_run: true,
      to_check: [
        claim(),
        claim({ id: "c-2", member_name: "Casey Holloway", can_decide: false }),
      ],
    });
    draw();
    expect(screen.getByText(RUSH_BOUNTY_WORDS.toCheck)).toBeTruthy();
    const confirms = screen.getAllByRole("button", {
      name: RUSH_BOUNTY_WORDS.confirm,
    });
    // Their own claim waits for someone else.
    expect(confirms).toHaveLength(1);
    await userEvent.click(confirms[0]!);
    expect(state.confirm).toHaveBeenCalledWith("c-1", expect.anything());
  });

  it("says so when nothing is posted yet", () => {
    state.board = board({ bounties: [] });
    draw();
    expect(screen.getByText(RUSH_BOUNTY_WORDS.empty)).toBeTruthy();
  });

  it("posts a bounty from the form with its limits", async () => {
    state.board = board({ can_run: true, bounties: [] });
    draw(true);
    const dialog = screen.getByRole("dialog");
    await userEvent.type(
      within(dialog).getByRole("textbox", { name: "What to do" }),
      "Work the tabling table",
    );
    const places = within(dialog).getByRole("textbox", { name: "Places" });
    await userEvent.type(places, "3");
    await userEvent.click(within(dialog).getByRole("button", { name: "Post" }));
    expect(state.post).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Work the tabling table",
        points: 100,
        seats: 3,
        per_member: null,
      }),
      expect.anything(),
    );
  });

  it("turns a bounty in with what the member did", async () => {
    state.board = board();
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: RUSH_BOUNTY_WORDS.turnIn }),
    );
    const dialog = screen.getByRole("dialog");
    await userEvent.type(
      within(dialog).getByRole("textbox", { name: "What you did" }),
      "Brought Casey",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: RUSH_BOUNTY_WORDS.turnIn }),
    );
    expect(state.turnIn).toHaveBeenCalledWith(
      { id: "b-1", body: { proof_note: "Brought Casey", candidate_id: null } },
      expect.anything(),
    );
  });

  it("sends a claim back with a reason", async () => {
    state.board = board({ can_run: true, to_check: [claim()] });
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: RUSH_BOUNTY_WORDS.sendBack }),
    );
    const dialog = screen.getByRole("dialog");
    await userEvent.type(
      within(dialog).getByRole("textbox", { name: "What's missing" }),
      "Which prospect?",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: RUSH_BOUNTY_WORDS.sendBack }),
    );
    expect(state.sendBack).toHaveBeenCalledWith(
      { claimId: "c-1", reason: "Which prospect?" },
      expect.anything(),
    );
  });

  it("groups the member's quests, and lets one waiting for a check be given back", async () => {
    state.board = board({
      mine: [
        claim({
          id: "w",
          member_id: "me",
          status: "turned_in",
          can_decide: false,
        }),
        claim({
          id: "p",
          bounty_id: "b-2",
          bounty_title: "Work the tabling table",
          member_id: "me",
          status: "confirmed",
          can_decide: false,
        }),
      ],
    });
    draw();
    expect(screen.getAllByText("Waiting for a check").length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("Paid")).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: RUSH_BOUNTY_WORDS.giveBack }),
    );
    expect(state.giveBack).toHaveBeenCalledWith("w", expect.anything());
  });
});
