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
    useGiveBackRushBounty: idle,
    useEndRushBounty: idle,
    usePostRushBounty: idle,
    useChangeRushBounty: idle,
    useTurnInRushBounty: idle,
    useSendBackRushBounty: idle,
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

function draw() {
  return render(
    <RecruitmentBounties
      term="Recruitment"
      candidates={[]}
      today="2026-12-10"
      writable
      hold={null}
      posting={false}
      onPostingChange={vi.fn()}
    />,
  );
}

beforeEach(() => {
  state.board = undefined;
  state.take.mockReset();
  state.confirm.mockReset();
});

describe("the bounty board on web (#9507)", () => {
  it("pins each open bounty to the board, with the step the member can take", async () => {
    state.board = board();
    draw();
    const quests = screen.getByRole("region", { name: RUSH_BOUNTY_WORDS.board });
    expect(within(quests).getByText("Bring a prospect to the cookout")).toBeTruthy();
    expect(within(quests).getByText("Up to 3 times")).toBeTruthy();
    expect(within(quests).getByText("1 of 3 places left")).toBeTruthy();
    // No places: turned in straight away. Places: taken first.
    expect(within(quests).getByRole("button", { name: RUSH_BOUNTY_WORDS.turnIn })).toBeTruthy();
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
      to_check: [claim(), claim({ id: "c-2", member_name: "Casey Holloway", can_decide: false })],
    });
    draw();
    expect(screen.getByText(RUSH_BOUNTY_WORDS.toCheck)).toBeTruthy();
    const confirms = screen.getAllByRole("button", { name: RUSH_BOUNTY_WORDS.confirm });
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
});
