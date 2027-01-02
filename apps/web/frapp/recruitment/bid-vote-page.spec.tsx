import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RUSH_BOARD_WORDS } from "@repo/hooks";
import { RUSH_PROSPECT_WORDS } from "@repo/hooks/rush-prospect";
import {
  RUSH_BID_VOTE_NAME_AT as AT,
  rushBidVoteFixture,
  rushBidVoteNameFixture,
} from "@repo/hooks/rush-fixtures";
import {
  bidVoteOpenMoment,
  type RushBidVote,
  type RushBidVoteAction,
  type RushBidVoteName,
  type RushBidVotePick,
} from "@repo/hooks/rush-bid-vote";
import type { useRushBidVoteAbout } from "@repo/hooks/rush-bid-vote-about";
import {
  RUSH_BID_VOTE_ANSWER_TRACK,
  RUSH_BID_VOTE_WORDS as WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import { Link } from "@repo/ui/web/page-move";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { bidVoteAddress, PLACE_PATHS } from "../shell/pages";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { attachBidVote } from "../shell/use-bid-vote-live";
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
  /** When a name was last open, as the page hook keeps it. */
  opened: null as string | null,
  offline: false,
  busy: false,
  hold: null as string | null,
  rushOn: true,
  permissions: [] as string[],
  windowForm: "wide" as "wide" | "narrow" | "rail",
  /** The page's own width; `null` as jsdom has it, with no layout. */
  width: null as number | null,
  answer: vi.fn(),
  /** A runner's step the page took. */
  run: vi.fn(),
  attach: null as unknown,
  scrollWithin: vi.fn(),
  tryAgain: vi.fn(),
  /** What `useRushBidVoteAbout` reads of whoever is up. */
  about: {} as ReturnType<typeof useRushBidVoteAbout>,
  aboutAsked: {} as Parameters<typeof useRushBidVoteAbout>[0],
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@repo/ui/web/window-form", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/window-form")>()),
  useWholeWindowForm: () => state.windowForm,
}));
vi.mock("../shell/use-window-form", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useWindowForm: () => state.windowForm,
}));
vi.mock("../ui/element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: state.width }),
}));
vi.mock("@repo/ui/web/scroll-within", () => ({
  scrollWithin: state.scrollWithin,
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
vi.mock("@repo/hooks/rush-bid-vote-about", () => ({
  useRushBidVoteAbout: (asked: Parameters<typeof useRushBidVoteAbout>[0]) => {
    state.aboutAsked = asked;
    return state.about;
  },
}));
vi.mock("@repo/hooks/use-rush-bid-vote", async () => {
  const { useState } = await import("react");
  const { pickBidVoteName, rushBidVoteView } =
    await import("@repo/hooks/rush-bid-vote");
  return {
    useRushBidVotePage: ({
      voteId,
      attach,
      bigScreen,
    }: {
      voteId: string | null;
      attach: unknown;
      bigScreen: boolean;
    }) => {
      const [pick, setPick] = useState<RushBidVotePick | null>(null);
      const [asking, setAsking] = useState<string | null>(null);
      state.attach = attach;
      const vote = voteId ? (state.vote as RushBidVote | null) : null;
      const view = vote
        ? rushBidVoteView(vote, {
            now: new Date("2026-11-05T02:00:00Z"),
            viewerId: "me",
            pick,
            opened: state.opened,
            offline: state.offline,
            busy: state.busy,
            bigScreen,
          })
        : null;
      const asked =
        [view?.headerAction, ...(view?.actions ?? [])].find(
          (action) => action?.confirm && action.key === asking,
        ) ?? null;
      return {
        state: state.read,
        view,
        answer: state.answer,
        ask: (action: RushBidVoteAction) => {
          if (action.disabled) return;
          if (action.confirm) setAsking(action.key);
          else state.run(action.step);
        },
        asked,
        cancel: () => setAsking(null),
        confirm: () => {
          if (!asked || asked.disabled) return;
          setAsking(null);
          state.run(asked.step);
        },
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

const VOTE = bidVoteAddress("v1");
const COUNTS = { yes_count: 39, no_count: 4, abstain_count: 1 };

const owen = (over: Partial<RushBidVoteName> = {}) =>
  rushBidVoteNameFixture(over);
const nico = (over: Partial<RushBidVoteName> = {}) =>
  rushBidVoteNameFixture({
    id: "n2",
    candidate_id: "p2",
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

const ROUTER = {} as AppRouterInstance;
const WithRouter = ({ children }: { children: ReactNode }) => (
  <AppRouterContext value={ROUTER}>{children}</AppRouterContext>
);
const draw = (vote: RushBidVote | null) => {
  state.vote = vote;
  return render(<BidVotePage voteId="v1" />, { wrapper: WithRouter });
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const noButton = (name: string | RegExp) =>
  expect(screen.queryByRole("button", { name })).toBeNull();
const answers = (name: string) =>
  within(screen.getByRole("group", { name: `Your vote on ${name}` }))
    .getAllByRole("button")
    .map((pill) => pill.textContent);
const press = (name: string | RegExp) => userEvent.click(button(name));
/** Everything the page's recorder is given about a control's press. */
const recorded = (control: Element) =>
  [...control.attributes]
    .filter(({ name }) => name.startsWith("data-ph"))
    .map(({ name, value }) => `${name}=${value}`)
    .sort();
/** A runner's question, by its title. */
const question = (name: string) => within(screen.getByRole("dialog", { name }));

beforeEach(() => {
  cleanup();
  Object.assign(state, {
    read: "ready",
    opened: null,
    offline: false,
    busy: false,
    hold: null,
    rushOn: true,
    permissions: ["members:view", "rush:view"],
    windowForm: "wide",
    width: null,
    about: {
      notes: [],
      showAll: null,
      facts: [],
      loading: false,
      loadingNotes: false,
      failed: null,
      tryAgain: vi.fn(),
    },
  });
  for (const fn of [
    state.answer,
    state.run,
    state.scrollWithin,
    state.tryAgain,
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
    expect(screen.getByText("Your vote is anonymous.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Bid vote · 1 of 2",
    );
    expect(screen.getByText("31 of 47 have voted")).toBeInTheDocument();
    expect(answers("Owen Bradley")).toEqual(["No", "Abstain", "Yes"]);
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
    expect(answers("Owen Bradley")).toEqual(["No", "Abstain", "Yes"]);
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
    // It opens under its button, which stays where it was pressed.
    expect(
      button("Hide the count").compareDocumentPosition(
        screen.getByText(count),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByText(WORDS.hushed)).toBeNull();
    await press("Next person");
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

  it("asks before a vote is taken again, and before a skip that drops votes", async () => {
    const { unmount } = draw(
      inRoom({
        viewer_runs: true,
        names: [owen({ ...AT.closed, ...COUNTS }), nico(AT.waiting)],
      }),
    );
    await press("Vote again");
    expect(state.run).not.toHaveBeenCalled();
    const again = question("Vote again on Owen Bradley?");
    expect(
      again.getByText("This removes the result. It can't be undone."),
    ).toBeInTheDocument();
    await userEvent.click(again.getByRole("button", { name: "Vote again" }));
    expect(state.run.mock.calls).toEqual([[{ do: "open", nameId: "n1" }]]);
    unmount();

    state.run.mockReset();
    draw(
      inRoom({
        viewer_runs: true,
        names: [owen({ voted: 28 }), nico(AT.waiting)],
      }),
    );
    await press("Skip");
    expect(state.run).not.toHaveBeenCalled();
    const skip = question("Skip Owen Bradley?");
    expect(
      skip.getByText("28 votes are removed. This can't be undone."),
    ).toBeInTheDocument();
    await userEvent.click(skip.getByRole("button", { name: "Skip" }));
    expect(state.run.mock.calls).toEqual([[{ do: "skip", nameId: "n1" }]]);
  });

  it("skips at once while nobody has voted", async () => {
    draw(inRoom({ viewer_runs: true }));
    await press("Skip");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(state.run).toHaveBeenCalledWith({ do: "skip", nameId: "n1" });
  });

  it("stays on a name that ended without a result as the page looked on", async () => {
    // As the page hook keeps it while Owen is open.
    state.opened = bidVoteOpenMoment(inRoom());
    draw(
      inRoom({
        viewer_runs: true,
        names: [
          owen({ status: "ended", viewer_can_answer: false }),
          nico(AT.waiting),
        ],
      }),
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Owen Bradley" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("No result");
    await press("Next person");
    expect(state.run).toHaveBeenCalledWith({ do: "open", nameId: "n2" });
  });

  it("tells a voter what came of a name, and never the count", () => {
    draw(inRoom({ names: [owen(AT.closed), nico(AT.waiting)] }));
    expect(screen.getByRole("status")).toHaveTextContent("Passed");
    noButton("Show the count");
    noButton("Next person");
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
    expect(screen.queryByText(WORDS.hushed)).toBeNull();
    expect(screen.getByText("Finn Gallagher")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "No 0" }));
    expect(screen.getByText("Nobody")).toBeInTheDocument();
  });

  it("opens the next person's answers on Yes again", async () => {
    const seen = {
      ...AT.closed,
      ...COUNTS,
      names_seen_by: "everyone",
      viewer_sees_names: true,
    } as const;
    draw(inRoom({ names: [owen(seen), nico(seen)] }));
    const yes = () => screen.getByRole("tab", { name: /^Yes/ });
    const other = screen
      .getAllByRole("button", { name: /, Passed$/ })
      .find((row) => row.getAttribute("aria-current") !== "true");
    await userEvent.click(screen.getByRole("tab", { name: "No 0" }));
    expect(yes()).toHaveAttribute("aria-selected", "false");
    await userEvent.click(other!);
    expect(yes()).toHaveAttribute("aria-selected", "true");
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

  it("says a name picked ahead of its turn isn't open yet", async () => {
    draw(inRoom({ viewer_runs: true }));
    await press("Nico Ferrara, Not open yet");
    expect(
      screen.getByRole("heading", { level: 2, name: "Nico Ferrara" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Not open yet");
  });

  it("says what came of each beside the stage, and rings the one on it", () => {
    draw(
      inRoom({
        names: [
          owen(AT.closed),
          nico({ ...AT.closed, result: "not_passed" }),
          rushBidVoteNameFixture({
            ...AT.waiting,
            id: "n3",
            candidate_id: "p3",
            display_name: "Kai Nakamura",
          }),
        ],
      }),
    );
    const rows = within(screen.getByRole("list")).getAllByRole("button");
    expect(rows.map((row) => row.textContent)).toEqual([
      "OBOwen BradleyPassed",
      "NFNico FerraraNot passed",
      "KNKai Nakamura",
    ]);
    expect(
      rows.filter((row) => row.getAttribute("aria-current") === "true"),
    ).toHaveLength(1);
  });

  it("keeps what members wrote off a page the room is looking at", () => {
    const vote = inRoom({ viewer_runs: true });
    const { unmount } = draw(vote);
    expect(state.aboutAsked.hidden).toBe(true);
    unmount();
    state.windowForm = "narrow";
    draw(vote);
    expect(state.aboutAsked.hidden).toBe(false);
  });

  it("keeps the name on the stage in view in the list beside it", async () => {
    const names = [owen(), nico(AT.waiting)];
    const { rerender } = draw(inRoom({ viewer_runs: true, names }));
    const inView = () =>
      state.scrollWithin.mock.calls.map(([node]) =>
        within(node as HTMLElement)
          .getByRole("button")
          .getAttribute("aria-label"),
      );
    expect(inView()).toEqual(["Owen Bradley, Voting"]);

    // A vote coming in moves nobody.
    state.scrollWithin.mockReset();
    state.vote = inRoom({
      viewer_runs: true,
      names: [owen({ voted: 32 }), nico(AT.waiting)],
    });
    rerender(<BidVotePage voteId="v1" />);
    expect(inView()).toEqual([]);

    state.vote = inRoom({
      viewer_runs: true,
      names: [owen(AT.closed), nico()],
    });
    rerender(<BidVotePage voteId="v1" />);
    expect(inView()).toEqual(["Nico Ferrara, Voting"]);
  });

  it("brings the stage back into view as a name is picked under it", async () => {
    state.windowForm = "rail";
    state.width = 390;
    draw(inRoom({ viewer_runs: true }));
    // Over the list the page opens at its top, so nothing scrolls by itself.
    expect(state.scrollWithin).not.toHaveBeenCalled();
    await press("Nico Ferrara, Not open yet");
    expect(state.scrollWithin).toHaveBeenCalledTimes(1);
    const [stage, how] = state.scrollWithin.mock.calls[0]!;
    expect(how).toEqual({ block: "start" });
    expect(
      within(stage as HTMLElement).getByRole("heading", {
        level: 2,
        name: "Nico Ferrara",
      }),
    ).toBeInTheDocument();
  });

  it.each([
    ["one column", 390],
    ["two", 1200],
  ])("reads the next person from their name down, in %s", (_, width) => {
    state.windowForm = "rail";
    state.width = width;
    const { rerender } = draw(forADay({ names: [owen(), nico()] }));
    const scrollers = () => {
      const found: HTMLElement[] = [];
      let node = document.querySelector("h2")!.parentElement;
      for (; node; node = node.parentElement) {
        if (node.className.includes("overflow-y-auto")) found.push(node);
      }
      return found;
    };
    expect(scrollers()).not.toHaveLength(0);
    for (const box of scrollers()) box.scrollTop = 300;
    state.vote = forADay({ names: [owen({ viewer_answer: "yes" }), nico()] });
    rerender(<BidVotePage voteId="v1" />);
    expect(
      screen.getByRole("heading", { level: 2, name: "Nico Ferrara" }),
    ).toBeInTheDocument();
    expect(scrollers().map((box) => box.scrollTop)).toEqual([0]);
  });

  it("joins the vote's live count with the app's own adapter", () => {
    draw(inRoom());
    expect(state.attach).toBe(attachBidVote);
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
      expect(recorded(control).join(" ")).not.toMatch(/Owen|Nico/);
    }
  });

  it("holds a runner's controls offline, with the reason", () => {
    state.offline = true;
    draw(inRoom({ viewer_runs: true }));
    for (const control of ["Close voting", "Skip", "End the vote"]) {
      expect(button(control)).toHaveAccessibleDescription("You're offline");
    }
  });

  it("puts the header's action behind its menu as it narrows, and keeps the names", async () => {
    state.windowForm = "rail";
    state.width = 390;
    draw(inRoom({ viewer_runs: true }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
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
  const answered = (over: Partial<RushBidVote> = {}) =>
    forADay({
      names: [owen({ viewer_answer: "yes" }), nico({ viewer_answer: "no" })],
      ...over,
    });

  it("asks about whoever is left, one at a time, with the others beside them", async () => {
    draw(forADay({ names: [owen({ viewer_answer: "yes" }), nico()] }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Bid vote · 1 left",
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Nico Ferrara" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Closes .*Your vote is/)).toBeInTheDocument();
    expect(answers("Nico Ferrara")).toEqual(["No", "Abstain", "Yes"]);
    await press("Abstain");
    expect(state.answer).toHaveBeenCalledWith(
      expect.objectContaining({ nameId: "n2" }),
      "abstain",
    );
    noButton("Close voting");

    // Somebody answered already is one press away, with their answer.
    await press("Owen Bradley, Yes");
    expect(button("Yes")).toHaveAttribute("aria-pressed", "true");
  });

  it("lists everybody once each is answered, where any can be changed", async () => {
    draw(answered());
    expect(
      screen.getByRole("heading", { level: 2, name: "That's everyone" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^You can change an answer until /)).toBeVisible();
    expect(
      screen
        .getAllByRole("button", { pressed: true })
        .map((pill) => pill.textContent),
    ).toEqual(["Yes", "No"]);
    await userEvent.click(
      within(
        screen.getByRole("group", { name: "Your vote on Nico Ferrara" }),
      ).getByRole("button", { name: "Abstain" }),
    );
    expect(state.answer).toHaveBeenCalledWith(
      expect.objectContaining({ nameId: "n2" }),
      "abstain",
    );
  });

  it("leaves Abstain out where members can't", () => {
    draw(
      answered({
        names: [
          owen({ can_abstain: false, viewer_answer: "yes" }),
          nico({ viewer_answer: "no" }),
        ],
      }),
    );
    expect(answers("Owen Bradley")).toEqual(["No", "Yes"]);
    expect(answers("Nico Ferrara")).toEqual(["No", "Abstain", "Yes"]);
  });

  it("closes from the header, asking first", async () => {
    draw(forADay({ viewer_runs: true }));
    // Each member's own page, so a runner answers here at any width.
    expect(answers("Owen Bradley")).toEqual(["No", "Abstain", "Yes"]);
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
    const [owens] = screen.getAllByRole("listitem");
    expect(owens).toHaveTextContent("Too few voted, 12 of the 24 needed");
    await press("Keep open another day");
    expect(state.run).toHaveBeenCalledWith({ do: "extend", voteId: "v1" });
    await press("End without a result");
    expect(
      screen.getByRole("dialog", { name: "End the vote?" }),
    ).toHaveTextContent("Owen Bradley ends without a result.");
  });

  it("tells whoever runs it how many have voted on each name", () => {
    const names = [
      owen({ voted: 31, viewer_answer: "yes" }),
      nico({ voted: 12, viewer_answer: "no" }),
    ];
    const { unmount } = draw(answered({ viewer_runs: true, names }));
    const row = (name: string) =>
      screen
        .getAllByRole("listitem")
        .find((item) => item.textContent?.includes(name));
    expect(row("Owen Bradley")).toHaveTextContent("31 of 47 voted");
    expect(row("Nico Ferrara")).toHaveTextContent("12 of 47 voted");
    expect(answers("Owen Bradley")).toEqual(["No", "Abstain", "Yes"]);
    unmount();

    draw(answered({ names }));
    expect(screen.queryByText(/of 47 voted/)).toBeNull();
  });

  it("says how many names would close short of quorum", async () => {
    draw(forADay({ viewer_runs: true, names: [owen({ voted: 31 }), nico()] }));
    await press("Close voting");
    expect(
      question("Close voting?").getByText(/1 of them is short of quorum\./),
    ).toBeInTheDocument();
  });

  it("draws one name as the room does, rules and all", () => {
    draw(forADay({ names: [owen()] }));
    expect(
      screen.getByRole("heading", { level: 2, name: "Owen Bradley" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Closes .*anonymous/)).toBeInTheDocument();
    expect(answers("Owen Bradley")).toEqual(["No", "Abstain", "Yes"]);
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
    expect(screen.getAllByText(/39 yes, 4 no, 1 abstained/)).toHaveLength(2);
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

/**
 * An answer is secret (`spec/behavior/rush.md` § Voting on bids), and every
 * press is recorded: what is recorded of one can't tell it from the others.
 */
describe("What is recorded of an answer", () => {
  it.each([
    ["the stage", (name: RushBidVoteName) => inRoom({ names: [name] })],
    [
      "the list",
      ({ viewer_answer, ...name }: RushBidVoteName) =>
        forADay({
          names: [
            { ...name, viewer_answer: viewer_answer ?? "yes" },
            nico({ viewer_answer: "no" }),
          ],
        }),
    ],
  ])("is one name on %s, whatever is picked", (_where, vote) => {
    const all = new Set<string>();
    for (const viewer_answer of [null, "yes", "no", "abstain"] as const) {
      const { unmount } = draw(vote(owen({ viewer_answer })));
      const group = within(
        screen.getByRole("group", { name: "Your vote on Owen Bradley" }),
      );
      for (const pill of group.getAllByRole("button")) {
        const press = recorded(pill);
        expect(press).toContain(
          `data-ph-capture-attribute-target=${RUSH_BID_VOTE_ANSWER_TRACK}`,
        );
        all.add(press.join(" "));
      }
      unmount();
    }
    expect([...all]).toHaveLength(1);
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
  /** The vote over `at`, which opened it, or from a link with `at` left out. */
  const opened = async (at?: string) => {
    state.vote = inRoom();
    inShell({
      at: at ?? VOTE,
      draw: ({ address }) =>
        address === VOTE ? (
          <BidVotePage voteId="v1" />
        ) : (
          <Pane>
            <PaneHeader title={address} />
            <Link href={VOTE}>The vote</Link>
          </Pane>
        ),
    });
    if (at) await userEvent.click(screen.getByRole("link"));
    expect(spotOf(screen.getByText("Your vote is anonymous."))).toBe("middle");
    expect(screen.queryByRole("button", { name: /^Close/ })).toBeNull();
  };
  const back = () => screen.getByRole("button", { name: /^Back/ });

  it("goes to the page it was opened from, and to Recruitment from a link", async () => {
    await opened("/chat?channel=c1");
    await userEvent.click(back());
    await waitFor(() => expect(shown().address).toBe("/chat?channel=c1"));
    cleanup();

    await opened();
    await userEvent.click(back());
    await waitFor(() => expect(shown().address).toBe(PLACE_PATHS.recruitment));
  });

  it("goes to Chat for a voter Recruitment is shut to", async () => {
    state.permissions = ["members:view"];
    await opened();
    expect(back()).toHaveAccessibleName("Back to Chat");
    await userEvent.click(back());
    await waitFor(() => expect(shown().address).toMatch(/^\/chat/));
  });
});

describe("What the chapter knows of whoever is up", () => {
  const said = (id: string) => ({
    id,
    name: "Cole Hartman",
    src: null,
    tint: { fill: "transparent", text: "inherit" },
    day: "November 1",
    words: `Note ${id}`,
  });

  it("shows what members say and how lately anyone was in touch", async () => {
    const show = vi.fn();
    state.about = {
      ...state.about,
      notes: [said("a"), said("b")],
      showAll: { label: "Show all 5", show },
      facts: [{ key: "last", words: "Last contact November 1" }],
    };
    draw(forADay());
    for (const words of ["Note a", "Note b", "Last contact November 1"]) {
      expect(screen.getByText(words)).toBeInTheDocument();
    }
    expect(state.aboutAsked.name?.candidateId).toBe("p1");
    expect(state.aboutAsked.upNext?.candidateId).toBe("p2");
    await press("Show all 5");
    expect(show).toHaveBeenCalledTimes(1);
  });

  it("holds the answers until the card has its height", () => {
    state.about = { ...state.about, loading: true, loadingNotes: true };
    const { rerender } = draw(forADay());
    expect(
      screen.getByLabelText(RUSH_PROSPECT_WORDS.loadingNotes),
    ).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Your vote/ })).toBeNull();
    state.about = { ...state.about, loading: false, loadingNotes: false };
    rerender(<BidVotePage voteId="v1" />);
    expect(answers("Owen Bradley")).toHaveLength(3);
  });

  it("says what couldn't be read, and still takes an answer", async () => {
    state.about = { ...state.about, failed: WORDS.failed.about };
    draw(forADay());
    expect(screen.getByText(WORDS.failed.about)).toBeInTheDocument();
    await press("Try again");
    expect(state.about.tryAgain).toHaveBeenCalledTimes(1);
    expect(answers("Owen Bradley")).toHaveLength(3);
  });
});
