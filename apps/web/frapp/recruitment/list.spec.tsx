import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localIsoDate } from "@repo/formatting";
import {
  rushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import {
  RUSH_NO_RESULTS,
  rushCandidateFixture,
  RUSH_STAGE_STAMP,
  rushStageFixture,
} from "@repo/hooks/rush-fixtures";
import { ProspectList } from "./list";

/** The list's own width; `null` is jsdom's, unmeasured. */
const width = vi.hoisted(() => ({ current: null as number | null }));
vi.mock("../ui/element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: width.current }),
}));

/**
 * Recruitment's List (R14List, step 3G2 of #6457): its sort, the closed
 * list's reason, a row's Move to and Give to, and what a role or a hold
 * leaves out.
 */

const state = vi.hoisted(() => ({
  setOwner: vi.fn(),
  roster: [] as { user_id: string; display_name: string }[],
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "me",
  useChapterRoster: () => ({ data: state.roster }),
  useSetRushOwner: () => ({ mutate: state.setOwner, isPending: false }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

function stage(
  key: string,
  label: string,
  position: number,
  category = key,
): RushStage {
  return rushStageFixture(
    key,
    label,
    category as RushStage["category"],
    position,
    {
      ...RUSH_STAGE_STAMP,
      id: `s-${key}`,
    },
  );
}

const STAGES = [
  stage("new", "New", 0),
  stage("contacted", "Contacted", 1),
  stage("met", "Met", 2),
  stage("closed", "Closed", 3, "closed"),
];

/** Built from today on this machine, so the day holds in any time zone. */
const TODAY = localIsoDate(new Date());
function daysAgo(days: number): string {
  const day = new Date();
  day.setDate(day.getDate() - days);
  return localIsoDate(day);
}

function prospect(
  id: string,
  overrides: Partial<RushPipelineCandidate> = {},
): RushPipelineCandidate {
  return rushCandidateFixture({
    id,
    display_name: `Prospect ${id}`,
    created_by: "u1",
    created_at: "2026-11-01T12:00:00Z",
    ...RUSH_NO_RESULTS,
    last_contact_on: TODAY,
    ...overrides,
  });
}

// Added on fixed instants (string order, so no time zone moves them):
// Owen first, then Blake, then Ada last.
const OPEN = [
  prospect("owen", {
    display_name: "Owen Tran",
    created_at: "2026-11-01T12:00:00Z",
    rating_average: 4.2,
  }),
  prospect("blake", {
    display_name: "Blake Farrow",
    stage: "met",
    created_at: "2026-11-02T12:00:00Z",
    owner_id: "u2",
    owner_name: "Adrian Soto",
    last_contact_on: daysAgo(1),
  }),
  prospect("ada", {
    display_name: "Ada Lin",
    stage: "contacted",
    created_at: "2026-11-03T12:00:00Z",
  }),
];

const EXEC = [
  "members:view",
  "rush:view",
  "rush:add",
  "rush:notes",
  "rush:vote",
  "rush:view_results",
  "rush:manage",
];

type Props = Parameters<typeof ProspectList>[0];

function draw(overrides: Partial<Props> = {}) {
  const props: Props = {
    stages: STAGES,
    tags: [],
    candidates: OPEN,
    access: rushPipelineAccess(EXEC),
    hold: null,
    closed: false,
    openId: null,
    staleDays: 7,
    today: TODAY,
    onOpen: vi.fn(),
    onMove: vi.fn(),
    ...overrides,
  };
  render(<ProspectList {...props} />);
  return props;
}

/** The names down the list, top to bottom. */
function names(): string[] {
  const body = screen.getAllByRole("rowgroup")[1]!;
  return within(body)
    .getAllByRole("row")
    .map((row) => within(row).getAllByRole("button")[0]!.textContent ?? "");
}

function headers(): string[] {
  return screen
    .getAllByRole("columnheader")
    .map((th) => th.textContent ?? "")
    .filter((text) => text !== "" && text !== "Actions");
}

async function openMenu(name: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: `More for ${name}` }));
  return user;
}

beforeEach(() => {
  state.setOwner = vi.fn();
  state.roster = [
    { user_id: "me", display_name: "Cole Hartman" },
    { user_id: "u2", display_name: "Adrian Soto" },
    { user_id: "u3", display_name: "Brandon Yee" },
  ];
});
afterEach(() => {
  cleanup();
  width.current = null;
});

describe("Recruitment's List (R14List)", () => {
  it("opens newest first, with Name, Stage, Owner, Follow-up, Last contact and Rating", () => {
    draw();
    expect(names()).toEqual(["Ada Lin", "Blake Farrow", "Owen Tran"]);
    expect(headers()).toEqual([
      "Name",
      "Stage",
      "Owner",
      "Follow-up",
      "Last contact",
      "Rating",
    ]);
    expect(screen.getAllByText("No owner")).toHaveLength(2);
    expect(screen.getByLabelText("Rated 4.2 of 5")).toBeInTheDocument();
  });

  it("keeps Stage beside a prospect, and leaves the names alone in a phone's window", () => {
    width.current = 500;
    draw();
    expect(headers()).toEqual(["Name", "Stage"]);
    cleanup();
    width.current = 230;
    draw();
    expect(headers()).toEqual(["Name"]);
  });

  it("sorts by a column's header, and flips it on a second press", async () => {
    draw();
    const user = userEvent.setup();
    const name = () => screen.getByRole("columnheader", { name: "Name" });
    expect(name()).toHaveAttribute("aria-sort", "none");

    await user.click(within(name()).getByRole("button"));
    expect(names()).toEqual(["Ada Lin", "Blake Farrow", "Owen Tran"]);
    expect(name()).toHaveAttribute("aria-sort", "ascending");

    await user.click(within(name()).getByRole("button"));
    expect(names()).toEqual(["Owen Tran", "Blake Farrow", "Ada Lin"]);
    expect(name()).toHaveAttribute("aria-sort", "descending");

    const stageHeader = screen.getByRole("columnheader", { name: "Stage" });
    await user.click(within(stageHeader).getByRole("button"));
    expect(names()).toEqual(["Owen Tran", "Ada Lin", "Blake Farrow"]);
  });

  it("draws the open prospect as current, and its name opens it", async () => {
    const props = draw({ openId: "blake" });
    const user = userEvent.setup();
    expect(
      screen.getByRole("button", { name: "Blake Farrow" }).closest("tr"),
    ).toHaveAttribute("aria-current", "true");
    await user.click(screen.getByRole("button", { name: "Ada Lin" }));
    expect(props.onOpen).toHaveBeenCalledWith(OPEN[2]);
  });

  it("adds the closed list's reason column", () => {
    draw({
      closed: true,
      candidates: [
        prospect("jonah", {
          display_name: "Jonah Reeves",
          stage: "closed",
          closed_reason: "no_response",
        }),
      ],
    });
    expect(headers()).toContain("Closed reason");
    expect(headers()).not.toContain("Follow-up");
    const row = screen
      .getByRole("button", { name: "Jonah Reeves" })
      .closest("tr")!;
    expect(within(row).getByText("No response")).toBeInTheDocument();
    cleanup();
    draw({
      closed: true,
      candidates: [
        prospect("quinn", {
          display_name: "Quinn Barrett",
          stage: "closed",
          closed_reason: "not_interested",
          bid_state: "declined",
        }),
      ],
    });
    expect(screen.getByText("Said no to a bid")).toBeInTheDocument();
  });

  it("names a mark's place in the Stage column, and moves it only to Closed", async () => {
    draw({
      candidates: [
        prospect("oscar", {
          display_name: "Oscar Lindgren",
          stage: "bid_ready",
          bid_state: "extended",
        }),
        prospect("nolan", {
          display_name: "Nolan Fitch",
          stage: "bid_ready",
          bid_state: "accepted",
        }),
      ],
    });
    const row = (name: string) =>
      within(screen.getByRole("button", { name }).closest("tr")!);
    expect(row("Oscar Lindgren").getByText("Bid given")).toBeInTheDocument();
    expect(row("Nolan Fitch").getByText("Joined")).toBeInTheDocument();
    await openMenu("Oscar Lindgren");
    const moves = (await screen.findAllByRole("menuitem"))
      .map((item) => item.textContent)
      .filter((label) => label?.startsWith("Move to"));
    expect(moves).toEqual(["Move to Closed"]);
  });

  it("leaves Rating out for a role that doesn't see results", () => {
    draw({
      access: rushPipelineAccess(EXEC.filter((p) => p !== "rush:view_results")),
    });
    expect(headers()).not.toContain("Rating");
    expect(screen.queryByLabelText("Rated 4.2 of 5")).toBeNull();
  });

  it("moves a prospect from its menu's Move to", async () => {
    const props = draw();
    const user = await openMenu("Ada Lin");
    await user.click(
      await screen.findByRole("menuitem", { name: "Move to Met" }),
    );
    expect(props.onMove).toHaveBeenCalledWith(OPEN[2], [STAGES[2]]);
  });

  it("gives a prospect to a member from Give to", async () => {
    draw();
    const user = await openMenu("Blake Farrow");
    const giveTo = await screen.findByRole("menuitem", { name: "Give to" });
    act(() => giveTo.focus());
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getAllByRole("menu")).toHaveLength(2));
    const members = screen.getAllByRole("menu")[1]!;
    // Not to its owner already, and nobody is offered once it's owned.
    expect(
      within(members).queryByRole("menuitem", { name: "Adrian Soto" }),
    ).toBeNull();
    await user.click(
      within(members).getByRole("menuitem", { name: "Brandon Yee" }),
    );
    expect(state.setOwner).toHaveBeenCalledWith(
      {
        candidateId: "blake",
        ownerId: "u3",
        ownerName: "Brandon Yee",
        onlyIfUnowned: false,
      },
      expect.anything(),
    );
  });

  it("offers Give to a role that manages recruitment without working prospects", async () => {
    draw({
      access: rushPipelineAccess(EXEC.filter((p) => p !== "rush:add")),
    });
    const user = await openMenu("Ada Lin");
    const giveTo = await screen.findByRole("menuitem", { name: "Give to" });
    expect(screen.queryByRole("menuitem", { name: /^Move to/ })).toBeNull();
    act(() => giveTo.focus());
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getAllByRole("menu")).toHaveLength(2));
    await user.click(
      within(screen.getAllByRole("menu")[1]!).getByRole("menuitem", {
        name: "Adrian Soto",
      }),
    );
    expect(state.setOwner).toHaveBeenCalledWith(
      {
        candidateId: "ada",
        ownerId: "u2",
        ownerName: "Adrian Soto",
        onlyIfUnowned: true,
      },
      expect.anything(),
    );
  });

  it("takes its sort from the page when the page holds it", async () => {
    const onSortChange = vi.fn();
    draw({ sort: { key: "name", dir: "asc" }, onSortChange });
    expect(names()).toEqual(["Ada Lin", "Blake Farrow", "Owen Tran"]);
    await userEvent
      .setup()
      .click(
        within(screen.getByRole("columnheader", { name: "Name" })).getByRole(
          "button",
        ),
      );
    expect(onSortChange).toHaveBeenCalledWith({ key: "name", dir: "desc" });
    // Held by the page: unchanged until the page passes the new one.
    expect(names()).toEqual(["Ada Lin", "Blake Farrow", "Owen Tran"]);
  });

  it("names an owner the roster no longer has", () => {
    draw({
      candidates: [prospect("gone", { owner_id: "u9", owner_name: null })],
    });
    expect(screen.getByText("A former member")).toBeInTheDocument();
  });

  it("offers no Move to or Give to under the paid-write hold", async () => {
    draw({ hold: "Payment past due" });
    await openMenu("Ada Lin");
    await screen.findByRole("menuitem", { name: "Open" });
    expect(screen.queryByRole("menuitem", { name: /^Move to/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Give to" })).toBeNull();
  });

  it("marks an open prospect who may be a duplicate, and not one whose work is over (#5985)", () => {
    draw({
      candidates: [
        prospect("owen", {
          display_name: "Owen Tran",
          possible_duplicate_id: "form",
        }),
        prospect("ada", {
          display_name: "Ada Lin",
          bid_state: "accepted",
          possible_duplicate_id: "form",
        }),
      ],
    });
    expect(
      screen.getAllByRole("button", { name: "Possible duplicate" }),
    ).toHaveLength(1);
    expect(
      within(screen.getByRole("row", { name: /Owen Tran/ })).getByRole(
        "button",
        { name: "Possible duplicate" },
      ),
    ).toBeInTheDocument();
  });

  it("draws nothing broken with no prospects", () => {
    draw({ candidates: [] });
    expect(
      screen.getByRole("table", { name: "Prospects" }),
    ).toBeInTheDocument();
  });
});
