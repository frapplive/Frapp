import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import { openedFrom } from "@/tests/opened-from";
import { createFrappClient } from "@repo/api-sdk";
import { localIsoDate } from "@repo/formatting";
import { FrappClientProvider } from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import type { RushPipelineCandidate, RushStage } from "@repo/hooks";
import {
  RUSH_NO_RESULTS,
  rushBidVoteFixture,
  rushCandidateFixture,
  rushPipelineFixture,
  RUSH_STAGE_STAMP,
  rushStageFixture,
} from "@repo/hooks/rush-fixtures";
import { RecruitmentPage } from "./recruitment-page";

/**
 * Recruitment's page in the new look, step 3G1 (#7360): the header, the
 * Board (R14Board) from the pipeline read, its search, a drag that moves a
 * stage, a move to Closed that asks why, and the lines a member without the
 * module, the role or any prospects sees. Then 3G1b to 3G4 (#7472 to #7475):
 * the Filter button and its chips, the List and the closed list behind the
 * header's count, and the prospect `?prospect=` opens beside them. The List
 * and the prospect's pane have specs of their own; here they are stand-ins
 * that say what they were given.
 */

const state = vi.hoisted(() => ({
  permissions: [] as string[] | undefined,
  modules: "ready" as "ready" | "loading" | "error" | "offline",
  rushOn: true,
  pipeline: undefined as unknown,
  hold: null as string | null,
  chatOnly: false,
  move: vi.fn(),
  mark: vi.fn(),
  toast: vi.fn(),
  layout: "grid" as "grid" | "list",
  vocabulary: undefined as Record<string, string> | undefined,
  params: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
  setLayout: vi.fn(),
  windowForm: "wide" as "wide" | "narrow" | "rail",
  pushAddress: vi.fn(),
  replaceAddress: vi.fn(),
  closeAddress: vi.fn(),
  settings: undefined as unknown,
  updateForm: vi.fn(),
  running: undefined as unknown,
  readsVote: vi.fn(),
}));

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@/lib/address/address", () => ({
  pushAddress: (changes: unknown) => state.pushAddress(changes),
  replaceAddress: (changes: unknown) => state.replaceAddress(changes),
  closeAddress: (names: unknown) => state.closeAddress(names),
  // jsdom has no Navigation API, so a page here is replaced, never gone back to.
  backToPage: () => false,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
  usePathname: () => "/rush",
  useSearchParams: () => state.params,
}));
vi.mock("../shell/use-window-form", () => ({
  useWindowForm: () => state.windowForm,
  useWholeWindowForm: () => state.windowForm,
}));
vi.mock("./bid-vote-page", () => ({
  BidVotePage: (props: { voteId: string }) => (
    <section aria-label={`Vote ${props.voteId}`} />
  ),
}));
vi.mock("@repo/hooks/use-rush-bid-vote", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRunningRushBidVote: (options: { enabled: boolean }) => {
    state.readsVote(options.enabled);
    return {
      data: options.enabled ? { vote: state.running ?? null } : undefined,
      isFetched: options.enabled,
    };
  },
  useRushBidVoteRunner: () => ({
    run: vi.fn(),
    start: vi.fn(),
    enterResults: vi.fn(),
    busy: false,
  }),
}));
vi.mock("./list", () => ({
  ProspectList: (props: {
    candidates: { id: string; display_name: string }[];
    closed: boolean;
    onOpen: (candidate: unknown) => void;
  }) => (
    <ul aria-label="List stand-in" data-closed={String(props.closed)}>
      {props.candidates.map((c) => (
        <li key={c.id}>
          <button type="button" onClick={() => props.onOpen(c)}>
            {c.display_name}
          </button>
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("./prospect-pane", () => ({
  ProspectPane: (props: {
    candidate: { display_name: string };
    onClose: () => void;
    back?: { to: string; onBack: () => void };
  }) => (
    <section aria-label={`Pane for ${props.candidate.display_name}`}>
      {props.back ? <span>Back to {props.back.to}</span> : null}
      <button type="button" onClick={props.onClose}>
        Close prospect
      </button>
    </section>
  ),
}));
vi.mock("./code-card", () => ({
  CodeCard: (props: { code: { name: string; path: string } }) => (
    <section aria-label={`Code ${props.code.name}`}>{props.code.path}</section>
  ),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useInterestFormSettings: () => ({
    data: state.settings,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useUpdateInterestForm: () => ({
    mutate: state.updateForm,
    isPending: false,
  }),
  useAddInterestFormLabel: () => ({ mutate: vi.fn(), isPending: false }),
  useCurrentChapter: () => ({
    data: { org_archetype: "ifc", vocabulary: state.vocabulary },
  }),
  useMyPermissions: () => ({
    data: state.permissions ? { permissions: state.permissions } : undefined,
    isError: false,
    refetch: vi.fn(),
  }),
  useRushPipeline: () => ({
    data: state.pipeline,
    isError: false,
    isFetching: false,
    fetchStatus: "idle",
    refetch: () => Promise.resolve(),
  }),
  useViewerUserId: () => "me",
}));
// The marks, the move and the add are read inside `@repo/hooks`, past a
// barrel mock.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "me" ? "Finn Gallagher" : id),
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush-pipeline")>()),
  useMoveRushStage: () => ({ mutate: state.move }),
  useRushMark: (mark: string) => ({
    mutateAsync: async (input: unknown) => state.mark(mark, input),
    isPending: false,
  }),
  useSetRushFollowUp: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAddRushProspect: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/list-layout", () => ({
  useListLayout: () => [state.layout, state.setLayout],
}));
vi.mock("../shell/read-only-row", () => ({
  ReadOnlyRow: () => (state.chatOnly ? "Read only" : null),
}));
vi.mock("../chat/chapter-modules", () => ({
  useChapterModules: () => ({
    status: state.modules,
    isEnabled: (key: string) => key === "rush" && state.rushOn,
    retry: vi.fn(),
  }),
  usePaidWriteHold: () => ({
    hold: state.hold,
    loading: false,
    chatOnly: state.chatOnly,
  }),
}));

const EXEC = [
  "members:view",
  "rush:view",
  "rush:add",
  "rush:notes",
  "rush:vote",
  "rush:view_results",
];

function stage(
  key: string,
  label: string,
  position: number,
  category = "working",
) {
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
  stage("engaged", "Engaged", 3),
  stage("bid_ready", "Bid ready", 4, "bid_ready"),
  stage("closed", "Closed", 5, "closed"),
];

/** Built from today on this machine, so the day holds in any time zone. */
const TODAY = localIsoDate(new Date());
const signedUp = (at: Date) => ({
  at: at.toISOString(),
  class_year: null,
  referrer_name: null,
});
function daysAgo(days: number): string {
  const day = new Date();
  day.setDate(day.getDate() - days);
  return localIsoDate(day);
}

function prospect(id: string, overrides: Partial<RushPipelineCandidate> = {}) {
  return rushCandidateFixture({
    id,
    display_name: `Prospect ${id}`,
    created_by: "u1",
    created_at: new Date().toISOString(),
    ...RUSH_NO_RESULTS,
    ...overrides,
  });
}

/** 64 open across five stages (20, 14, 11, 9, 10), and 3 closed. */
function bigPipeline() {
  const sizes: [string, number][] = [
    ["new", 20],
    ["contacted", 14],
    ["met", 11],
    ["engaged", 9],
    ["bid_ready", 10],
  ];
  const candidates = sizes.flatMap(([key, count]) =>
    Array.from({ length: count }, (_, i) =>
      prospect(`${key}-${i}`, { stage: key, last_contact_on: TODAY }),
    ),
  );
  for (let i = 0; i < 3; i += 1) {
    candidates.push(
      prospect(`closed-${i}`, { stage: "closed", closed_reason: "withdrew" }),
    );
  }
  return rushPipelineFixture({ stages: STAGES, candidates });
}

function column(label: string) {
  return screen.getByRole("region", { name: new RegExp(`^${label}`) });
}

beforeEach(() => {
  state.permissions = EXEC;
  state.modules = "ready";
  state.rushOn = true;
  state.pipeline = bigPipeline();
  state.hold = null;
  state.chatOnly = false;
  state.move = vi.fn();
  state.mark = vi.fn(async () => ({}));
  state.toast.mockReset();
  state.layout = "grid";
  state.vocabulary = undefined;
  state.params = new URLSearchParams();
  state.push = vi.fn();
  state.replace = vi.fn();
  state.setLayout = vi.fn();
  state.windowForm = "wide";
  state.pushAddress = vi.fn();
  state.replaceAddress = vi.fn();
  state.closeAddress = vi.fn();
  state.settings = {
    offered: true,
    form: {
      id: "f1",
      slug: "k3mz8qpt2a",
      path: "/f/k3mz8qpt2a",
      is_open: true,
      blurb: null,
      questions: [{ id: "q1" }, { id: "q2" }],
      ask_referrer: false,
      updated_at: "2026-11-01T12:00:00Z",
    },
    labels: [
      { id: "l1", label: "quad-table", path: "/f/k3mz8qpt2a?src=quad-table" },
    ],
  };
  state.updateForm = vi.fn();
  state.running = null;
  state.readsVote = vi.fn();
});
afterEach(cleanup);

describe("Recruitment's board (R14Board)", () => {
  it("draws a column per working stage with its count, and the header's open and closed", () => {
    render(<RecruitmentPage />);
    // The IFC default word, without a chapter vocabulary.
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Rush");
    expect(screen.getByText(/64 open/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "3 closed" }),
    ).toBeInTheDocument();
    const counts = ["New", "Contacted", "Met", "Engaged", "Bid ready"].map(
      (label) => within(column(label)).getAllByRole("listitem").length,
    );
    expect(counts).toEqual([20, 14, 11, 9, 10]);
    // Closed is behind the count, not a column.
    expect(
      screen.queryByRole("region", { name: /^Closed/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Board" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("names the page in the chapter's own word", () => {
    state.vocabulary = { recruitment: "Intake" };
    render(<RecruitmentPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Intake",
    );
  });

  it("gives a card one symbol, due before quiet, and stars only with results", () => {
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("due", {
          display_name: "Owen Tran",
          follow_up_on: TODAY,
          rating_average: 4.25,
          rating_count: 4,
        }),
        prospect("quiet", {
          display_name: "Marcus Lin",
          created_at: `${daysAgo(30)}T12:00:00`,
        }),
      ],
    };
    render(<RecruitmentPage />);
    const owen = screen.getByText("Owen Tran").closest("li")!;
    const symbols = within(owen).getAllByRole("button", {
      name: /Follow-up|Needs/,
    });
    expect(symbols).toHaveLength(1);
    expect(symbols[0]).toHaveAccessibleName("Follow-up today");
    expect(within(owen).getByLabelText("Rated 4.3 of 5")).toBeInTheDocument();
    const marcus = screen.getByText("Marcus Lin").closest("li")!;
    expect(
      within(marcus).getByRole("button", { name: "Needs follow-up" }),
    ).toBeInTheDocument();
    cleanup();

    state.permissions = EXEC.filter((key) => key !== "rush:view_results");
    render(<RecruitmentPage />);
    expect(screen.queryByLabelText(/^Rated/)).not.toBeInTheDocument();
  });

  it("marks a card whose prospect may be a duplicate", () => {
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("hand", {
          display_name: "Owen Tran",
          possible_duplicate_id: "form",
        }),
        prospect("form", { display_name: "Marcus Lin" }),
      ],
    };
    render(<RecruitmentPage />);
    const owen = screen.getByText("Owen Tran").closest("li")!;
    expect(
      within(owen).getByRole("button", { name: "Possible duplicate" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Possible duplicate" }),
    ).toHaveLength(1);
  });

  it("narrows the board by name as it is typed", async () => {
    const user = userEvent.setup();
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("a", { display_name: "Owen Tran" }),
        prospect("b", { display_name: "Marcus Lin", stage: "met" }),
      ],
    };
    render(<RecruitmentPage />);
    await user.type(screen.getByRole("searchbox"), "mar");
    expect(screen.getByText("Marcus Lin")).toBeInTheDocument();
    expect(screen.queryByText("Owen Tran")).not.toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), "z");
    expect(screen.getByText("No prospects match.")).toBeInTheDocument();
  });

  it("moves a card dropped on another column, and asks why before closing one", async () => {
    const user = userEvent.setup();
    state.pipeline = {
      ...bigPipeline(),
      candidates: [prospect("a", { display_name: "Owen Tran" })],
    };
    render(<RecruitmentPage />);
    const card = screen.getByText("Owen Tran").closest("li")!;
    const transfer = { setData: vi.fn(), effectAllowed: "" };
    fireEvent.dragStart(card, { dataTransfer: transfer });
    const target = column("Met");
    const over = createEvent.dragOver(target);
    fireEvent(target, over);
    expect(over.defaultPrevented).toBe(true);
    fireEvent.drop(target);
    expect(state.move).toHaveBeenCalledWith(
      { candidateId: "a", stage: "met", closedReason: undefined },
      expect.anything(),
    );

    // Closing goes through the card's menu, which asks why first.
    await user.click(
      screen.getByRole("button", { name: /More for Owen Tran/ }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Move to Closed" }));
    const dialog = screen.getByRole("dialog", {
      name: "Why is Owen Tran closed?",
    });
    expect(state.move).toHaveBeenCalledTimes(1);
    const commit = within(dialog).getByRole("button", {
      name: "Close prospect",
    });
    expect(commit).toHaveAttribute("aria-disabled", "true");
    await user.click(within(dialog).getByRole("button", { name: /Reason/ }));
    await user.click(screen.getByRole("option", { name: "No response" }));
    await user.click(commit);
    expect(state.move).toHaveBeenLastCalledWith(
      { candidateId: "a", stage: "closed", closedReason: "no_response" },
      expect.anything(),
    );
  });

  it("draws Bid given while someone is in it, whose card's ring marks them joined", async () => {
    const user = userEvent.setup();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    state.permissions = [...EXEC, "rush:bid"];
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("oscar", {
          display_name: "Oscar Lindgren",
          stage: "bid_ready",
          bid_state: "extended",
          bid_extended_at: yesterday.toISOString(),
          rating_average: 4.6,
          rating_count: 5,
        }),
        prospect("owen", { display_name: "Owen Tran" }),
        prospect("nolan", {
          display_name: "Nolan Fitch",
          stage: "bid_ready",
          bid_state: "accepted",
        }),
      ],
    };
    render(<RecruitmentPage />);
    const given = within(column("Bid given"));
    expect(given.getAllByRole("listitem")).toHaveLength(1);
    expect(given.getByText("Bid given yesterday")).toBeInTheDocument();
    expect(given.queryByLabelText(/^Rated/)).toBeNull();
    expect(given.getByRole("listitem")).toHaveAttribute("draggable", "false");
    expect(within(column("Bid ready")).getByText("0")).toBeInTheDocument();
    // Joined people are behind their count, and nobody is closed.
    expect(screen.queryByText("Nolan Fitch")).toBeNull();
    expect(
      screen.getByRole("button", { name: "1 joined" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /closed$/ })).toBeNull();

    // One ring on the board: nobody else was given a bid.
    await user.click(screen.getByRole("button", { name: /^Mark joined/ }));
    expect(state.mark).toHaveBeenCalledExactlyOnceWith("joined", {
      candidateId: "oscar",
      byName: "Finn Gallagher",
    });
    // The press is the ring's, not the card's.
    expect(state.pushAddress).not.toHaveBeenCalled();
    await waitFor(() => expect(state.toast).toHaveBeenCalledOnce());
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Marked Oscar joined",
        action: expect.objectContaining({ label: "Undo" }),
      }),
    );
    state.toast.mock.calls[0]![0].action.onAction();
    await waitFor(() =>
      expect(state.mark).toHaveBeenLastCalledWith(
        "notJoined",
        expect.objectContaining({ candidateId: "oscar" }),
      ),
    );
    cleanup();

    state.mark = vi.fn().mockRejectedValue({ statusCode: 409 });
    render(<RecruitmentPage />);
    await user.click(screen.getByRole("button", { name: /^Mark joined/ }));
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Couldn't mark them joined." }),
      ),
    );
  });

  it("moves the keyboard to the next card when a ring takes one away", async () => {
    const user = userEvent.setup();
    state.permissions = [...EXEC, "rush:bid"];
    const given = { stage: "bid_ready", bid_state: "extended" } as const;
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("a", { display_name: "Ada Lane", ...given }),
        prospect("b", { display_name: "Ben Ortiz", ...given }),
      ],
    };
    render(<RecruitmentPage />);
    const ring = (name: string) =>
      screen.getByRole("button", { name: `Mark joined: ${name}` });
    ring("Ada Lane").focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toHaveTextContent("Ben Ortiz");
    ring("Ben Ortiz").focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toHaveTextContent("Ada Lane");
  });

  it("draws no ring without rush:bid, or while paid writes are held", () => {
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("oscar", { stage: "bid_ready", bid_state: "extended" }),
      ],
    };
    render(<RecruitmentPage />);
    expect(column("Bid given")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Mark joined/ })).toBeNull();
    cleanup();
    state.permissions = [...EXEC, "rush:bid"];
    state.hold = "Read only";
    render(<RecruitmentPage />);
    expect(screen.queryByRole("button", { name: /^Mark joined/ })).toBeNull();
  });

  it("lets nobody drag or add in a chat only chapter, and says Read only (#8877)", () => {
    state.hold = "Read only";
    state.chatOnly = true;
    render(<RecruitmentPage />);
    expect(screen.queryByRole("button", { name: /^New / })).toBeNull();
    expect(screen.getByText("Read only")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")[0]).toHaveAttribute(
      "draggable",
      "false",
    );
  });

  it("doesn't let a card drag without rush:add", async () => {
    state.permissions = ["members:view", "rush:view"];
    render(<RecruitmentPage />);
    const card = screen.getAllByRole("listitem")[0]!;
    expect(card).toHaveAttribute("draggable", "false");
    // A card's menu only opens the prospect: no Move to.
    await userEvent.click(
      screen.getAllByRole("button", { name: /^More for/ })[0]!,
    );
    expect(screen.getByRole("menuitem", { name: "Open" })).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /^Move to/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "New prospect" }),
    ).not.toBeInTheDocument();
  });

  it("keeps every stage's column with a zero, over the empty place, before the first prospect", () => {
    state.pipeline = { ...bigPipeline(), candidates: [] };
    render(<RecruitmentPage />);
    expect(screen.getByText(EMPTY_PLACES.recruitment.line)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New prospect" }),
    ).toBeInTheDocument();
    expect(within(column("Bid ready")).getByText("0")).toBeInTheDocument();
    expect(screen.getByText("0 open")).toBeInTheDocument();
  });

  it("says why there's nothing for a role without rush:view, and with the module off", () => {
    state.permissions = ["members:view"];
    render(<RecruitmentPage />);
    expect(
      screen.getByText("Your role can't see the rush list."),
    ).toBeInTheDocument();
    cleanup();
    state.permissions = EXEC;
    state.rushOn = false;
    render(<RecruitmentPage />);
    expect(
      screen.getByText("Rush is off for this chapter."),
    ).toBeInTheDocument();
  });

  it("offers Sign-ups to every viewer, and its changes only to whoever manages recruitment", async () => {
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Sign-ups" }));
    expect(
      screen.getByRole("button", { name: "quad-table" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Take sign-ups" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New code" })).toBeNull();
    cleanup();
    state.permissions = [...EXEC, "rush:manage"];
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Sign-ups" }));
    expect(
      screen.getByRole("switch", { name: "Take sign-ups" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New code" }),
    ).toBeInTheDocument();
  });
});

describe("Recruitment's Summary and Sign-ups (3G6, #7499)", () => {
  function tile(key: string) {
    const found = document.querySelector(`[data-stat="${key}"]`);
    if (!(found instanceof HTMLElement)) throw new Error(`No ${key} tile`);
    return found;
  }

  it("counts the pipeline in five tiles and by stage, without search or filters", async () => {
    const pipeline = bigPipeline();
    pipeline.candidates[0] = prospect("bid", {
      stage: "bid_ready",
      bid_state: "accepted",
    });
    pipeline.candidates[1] = prospect("out", {
      stage: "bid_ready",
      bid_state: "extended",
      bid_extended_at: new Date().toISOString(),
    });
    state.pipeline = pipeline;
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Summary" }));
    expect(within(tile("open")).getByText("Open")).toBeInTheDocument();
    expect(within(tile("open")).getByText("63")).toBeInTheDocument();
    expect(within(tile("bidsGiven")).getByText("1")).toBeInTheDocument();
    expect(within(tile("joined")).getByText("1")).toBeInTheDocument();
    expect(screen.getByLabelText("New: 18")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("ranks the top rated only with rush:view_results, and a row opens the prospect", async () => {
    const pipeline = bigPipeline();
    pipeline.candidates[0] = prospect("star", {
      display_name: "Graham Tse",
      rating_average: 4.7,
      rating_count: 3,
    });
    state.pipeline = pipeline;
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Summary" }));
    await userEvent.click(screen.getByRole("button", { name: "Graham Tse" }));
    expect(state.pushAddress).toHaveBeenCalledWith({ prospect: "star" });
    cleanup();
    state.permissions = EXEC.filter((key) => key !== "rush:view_results");
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Summary" }));
    expect(screen.queryByText("Top rated")).toBeNull();
  });

  it("draws the form, its codes and today's sign-ups, and opens a code beside", async () => {
    state.permissions = [...EXEC, "rush:manage"];
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const pipeline = bigPipeline();
    pipeline.candidates.push(
      prospect("owen", {
        display_name: "Owen Tran",
        origin: "pnm",
        sign_up: signedUp(new Date()),
      }),
      prospect("old", {
        display_name: "Old Signup",
        origin: "pnm",
        sign_up: signedUp(yesterday),
      }),
    );
    state.pipeline = pipeline;
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Sign-ups" }));
    expect(
      screen.getByRole("switch", { name: "Take sign-ups" }),
    ).toHaveAttribute("aria-checked", "true");
    // Questions opens the form in Settings › Recruitment (R14Signups).
    const questions = screen.getByRole("link", { name: "Questions" });
    expect(questions).toHaveAttribute(
      "href",
      "/settings/chapter/recruitment?view=interest-form",
    );
    expect(questions.closest("[role=listitem]")).toHaveTextContent("2");
    expect(
      screen.getByRole("button", { name: "Owen Tran" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Old Signup" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "quad-table" }));
    expect(
      screen.getByRole("region", { name: "Code quad-table" }),
    ).toHaveTextContent("/f/k3mz8qpt2a?src=quad-table");
    await userEvent.click(
      screen.getByRole("button", { name: "Link with no code" }),
    );
    expect(
      screen.getByRole("region", { name: "Code Link with no code" }),
    ).toHaveTextContent("/f/k3mz8qpt2a");
    await userEvent.click(
      screen.getByRole("switch", { name: "Take sign-ups" }),
    );
    expect(state.updateForm).toHaveBeenCalledWith(
      { is_open: false },
      expect.anything(),
    );
  });

  it("opens Questions in Settings only for a role that manages recruitment", async () => {
    state.permissions = EXEC;
    state.pipeline = bigPipeline();
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Sign-ups" }));
    expect(screen.getByText("Questions")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Questions" })).toBeNull();
  });

  it("gives today's sign-ups to recruiters through the List on no owner", async () => {
    state.permissions = [...EXEC, "rush:manage"];
    const pipeline = bigPipeline();
    pipeline.candidates = [
      prospect("owen", {
        display_name: "Owen Tran",
        origin: "pnm",
        sign_up: signedUp(new Date()),
      }),
      prospect("taken", {
        display_name: "Taken One",
        owner_id: "u2",
        owner_name: "Ravi Shah",
      }),
    ];
    state.pipeline = pipeline;
    state.setLayout = vi.fn((layout: "grid" | "list") => {
      state.layout = layout;
    });
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Sign-ups" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Give to recruiters" }),
    );
    expect(state.setLayout).toHaveBeenCalledWith("list");
    const list = screen.getByRole("list", { name: "List stand-in" });
    expect(within(list).getByText("Owen Tran")).toBeInTheDocument();
    expect(within(list).queryByText("Taken One")).toBeNull();
  });

  it("says when the chapter isn't offered a form", async () => {
    state.permissions = [...EXEC, "rush:manage"];
    state.settings = { offered: false, form: null, labels: [] };
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Sign-ups" }));
    expect(
      screen.getByText(/aren't offered for NPHC chapters/),
    ).toBeInTheDocument();
  });
});

describe("Recruitment's filters (3G1b, #7472)", () => {
  // Search and Filter arriving with the prospects moved the header (#8867).
  it("draws Search and Filter while the prospects load, and not for a chapter with none", () => {
    state.pipeline = undefined;
    const { unmount } = render(<RecruitmentPage />);
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
    unmount();
    state.pipeline = { ...bigPipeline(), candidates: [] };
    render(<RecruitmentPage />);
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
  });

  it("drops words typed while it loaded when nobody is on the page", async () => {
    state.pipeline = undefined;
    const { rerender } = render(<RecruitmentPage />);
    await userEvent.type(screen.getByRole("searchbox"), "cas");
    state.pipeline = { ...bigPipeline(), candidates: [] };
    rerender(<RecruitmentPage />);
    expect(screen.queryByText("No prospects match.")).toBeNull();
  });

  it("leads the page with Search and Filter in a phone's window, once each", () => {
    state.windowForm = "rail";
    render(<RecruitmentPage />);
    const header = screen.getByRole("heading", { level: 1 }).closest("header");
    const filter = screen.getByRole("button", { name: "Filter" });
    expect(header).not.toContainElement(filter);
    expect(header).not.toContainElement(screen.getByRole("searchbox"));
  });

  it("draws one Filter button and no chips at rest", () => {
    render(<RecruitmentPage />);
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: "Filters on" }),
    ).not.toBeInTheDocument();
  });

  it("narrows the board to the viewer's own, and counts and chips the filter", async () => {
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("mine", { owner_id: "me", owner_name: "Me" }),
        prospect("theirs", { owner_id: "u2", owner_name: "Ravi Shah" }),
      ],
    };
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    await userEvent.click(screen.getByRole("button", { name: /^Owner/ }));
    await userEvent.click(screen.getByRole("option", { name: "You" }));
    expect(
      screen.getByRole("button", { name: "Filter, 1 on" }),
    ).toBeInTheDocument();
    expect(within(column("New")).getAllByRole("listitem")).toHaveLength(1);
    const chips = screen.getByRole("group", { name: "Filters on" });
    await userEvent.click(
      within(chips).getByRole("button", { name: "Remove filter Owner: You" }),
    );
    expect(within(column("New")).getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("Recruitment's address (#7713)", () => {
  it("turns Follow-up on from today's Follow up view, `?view=follow-up`", () => {
    state.params = new URLSearchParams("view=follow-up");
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("due", {
          display_name: "Owen Tran",
          follow_up_on: TODAY,
          follow_up_user_id: "me",
        }),
        prospect("later", { display_name: "Marcus Lin" }),
      ],
    };
    render(<RecruitmentPage />);
    expect(
      screen.getByRole("button", { name: "Filter, 1 on" }),
    ).toBeInTheDocument();
    const chips = screen.getByRole("group", { name: "Filters on" });
    expect(
      within(chips).getByRole("button", { name: /^Remove filter Follow-up/ }),
    ).toBeInTheDocument();
    expect(within(column("New")).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Owen Tran")).toBeInTheDocument();
  });

  it("shows a link's follow-ups whole, with no search left from before (#8644)", async () => {
    const client = createFrappClient({ baseUrl: "http://localhost" });
    const open = () =>
      render(
        <FrappClientProvider client={client} userId="me" chapterId="chapter-a">
          <RecruitmentPage />
        </FrappClientProvider>,
      );
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("due", {
          display_name: "Owen Tran",
          follow_up_on: TODAY,
          follow_up_user_id: "me",
        }),
        prospect("later", { display_name: "Marcus Lin" }),
      ],
    };
    open();
    await userEvent.type(screen.getByRole("searchbox"), "mar");
    cleanup();
    open();
    expect(screen.getByRole("searchbox")).toHaveValue("mar");
    cleanup();
    state.params = new URLSearchParams("view=follow-up");
    open();
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByText("Owen Tran")).toBeInTheDocument();
    dropAllKeptDrafts();
  });

  it("leaves the filters off for `?view=all`", () => {
    state.params = new URLSearchParams("view=all");
    render(<RecruitmentPage />);
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
  });
});

describe("Recruitment's filters, further (3G1b, #7472)", () => {
  function owned() {
    return {
      ...bigPipeline(),
      tags: [{ id: "t1", chapter_id: "c1", label: "Soccer", created_at: "" }],
      candidates: [
        prospect("mine", { owner_id: "me", owner_name: "Me", tag_ids: ["t1"] }),
        prospect("theirs", { owner_id: "u2", owner_name: "Ravi Shah" }),
      ],
    };
  }
  const pick = async (row: RegExp, option: string) => {
    await userEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    await userEvent.click(screen.getByRole("button", { name: row }));
    await userEvent.click(screen.getByRole("option", { name: option }));
    await userEvent.keyboard("{Escape}");
  };

  it("narrows the List by owner as it does the Board", async () => {
    state.layout = "list";
    state.pipeline = owned();
    render(<RecruitmentPage />);
    await pick(/^Owner/, "You");
    const list = screen.getByRole("list", { name: "List stand-in" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Prospect mine")).toBeInTheDocument();
  });

  it("clears every filter with Clear all", async () => {
    state.pipeline = owned();
    render(<RecruitmentPage />);
    await pick(/^Owner/, "You");
    await pick(/^Tag/, "Soccer");
    await userEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(
      screen.queryByRole("group", { name: "Filters on" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
    expect(within(column("New")).getAllByRole("listitem")).toHaveLength(2);
  });

  it("drops a tag's filter once the chapter deletes the tag", async () => {
    state.pipeline = owned();
    const { rerender } = render(<RecruitmentPage />);
    await pick(/^Tag/, "Soccer");
    expect(within(column("New")).getAllByRole("listitem")).toHaveLength(1);
    state.pipeline = {
      ...owned(),
      tags: [],
      candidates: owned().candidates.map((c) => ({ ...c, tag_ids: [] })),
    };
    rerender(<RecruitmentPage />);
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
    expect(within(column("New")).getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("Recruitment's List (3G2, #7473)", () => {
  it("says nobody is open, and offers the closed, when everyone is closed", async () => {
    state.layout = "list";
    state.pipeline = {
      ...bigPipeline(),
      candidates: bigPipeline().candidates.filter((c) => c.stage === "closed"),
    };
    render(<RecruitmentPage />);
    expect(screen.getByText("No open prospects.")).toBeInTheDocument();
    expect(screen.queryByText("No prospects yet.")).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "See the 3 closed" }),
    );
    expect(
      within(screen.getByRole("list", { name: "List stand-in" })).getAllByRole(
        "listitem",
      ),
    ).toHaveLength(3);
  });

  it("offers the first prospect on an empty List, as the Board does", () => {
    state.layout = "list";
    state.pipeline = { ...bigPipeline(), candidates: [] };
    render(<RecruitmentPage />);
    expect(screen.getByText(EMPTY_PLACES.recruitment.line)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New prospect" }),
    ).toBeInTheDocument();
  });

  it("lists only the open prospects", () => {
    state.layout = "list";
    render(<RecruitmentPage />);
    const list = screen.getByRole("list", { name: "List stand-in" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(64);
    expect(list).toHaveAttribute("data-closed", "false");
  });

  it("opens the closed prospects as a list from the header's count", async () => {
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("button", { name: "3 closed" }));
    expect(state.setLayout).toHaveBeenCalledWith("list");
  });

  it("opens the ones who joined as a list from the header's count", async () => {
    state.layout = "list";
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("a", { display_name: "Owen Tran" }),
        prospect("b", {
          display_name: "Nolan Fitch",
          stage: "bid_ready",
          bid_state: "accepted",
        }),
      ],
    };
    render(<RecruitmentPage />);
    const list = screen.getByRole("list", { name: "List stand-in" });
    expect(within(list).queryByText("Nolan Fitch")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "1 joined" }));
    const names = within(
      screen.getByRole("list", { name: "List stand-in" }),
    ).getAllByRole("listitem");
    expect(names.map((item) => item.textContent)).toEqual(["Nolan Fitch"]);
  });

  it("shows the closed list with its reasons once Stage is Closed", async () => {
    state.layout = "list";
    render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("button", { name: "3 closed" }));
    const list = screen.getByRole("list", { name: "List stand-in" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(list).toHaveAttribute("data-closed", "true");
    expect(
      screen.getByRole("button", { name: "Remove filter Stage: Closed" }),
    ).toBeInTheDocument();
  });
});

describe("A prospect beside the list (3G3 and 3G4, #7474 and #7475)", () => {
  it("opens from a row by its address, and replaces one already open", async () => {
    state.layout = "list";
    const { rerender } = render(<RecruitmentPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Prospect new-0" }),
    );
    expect(state.pushAddress).toHaveBeenCalledWith({ prospect: "new-0" });
    state.params = new URLSearchParams("prospect=new-0");
    rerender(<RecruitmentPage />);
    expect(
      screen.getByRole("region", { name: "Pane for Prospect new-0" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Prospect new-1" }),
    );
    expect(state.replaceAddress).toHaveBeenCalledWith({ prospect: "new-1" });
  });

  it("opens from a board card's name", async () => {
    render(<RecruitmentPage />);
    await userEvent.click(
      within(column("Met")).getByRole("button", { name: "Prospect met-0" }),
    );
    expect(state.pushAddress).toHaveBeenCalledWith({ prospect: "met-0" });
  });

  it("closes by going Back over the address it opened", async () => {
    state.params = new URLSearchParams("prospect=new-0");
    render(<RecruitmentPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Close prospect" }),
    );
    expect(state.closeAddress).toHaveBeenCalledWith(["prospect"]);
    expect(state.push).not.toHaveBeenCalled();
  });

  it("closes a prospect another page opened to that page, until the list is used (#8669)", async () => {
    openedFrom("prospect=new-0", "/chat?channel=c1");
    state.params = new URLSearchParams("prospect=new-0");
    render(<RecruitmentPage />);
    const close = screen.getByRole("button", { name: "Close prospect" });
    await userEvent.click(close);
    expect(state.replace).toHaveBeenCalledWith("/chat?channel=c1");
    expect(state.closeAddress).not.toHaveBeenCalled();

    state.replace.mockClear();
    await userEvent.click(screen.getByRole("heading", { level: 1 }));
    await userEvent.click(close);
    expect(state.closeAddress).toHaveBeenCalledWith(["prospect"]);
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("takes the page in a narrow window, with a way back to the list", () => {
    state.windowForm = "narrow";
    state.params = new URLSearchParams("prospect=new-0");
    render(<RecruitmentPage />);
    expect(screen.getByText("Back to Rush")).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: /^New/ }),
    ).not.toBeInTheDocument();
  });

  it("shares the room with the prospect up to the narrow width, and its stand-in fills too", () => {
    state.params = new URLSearchParams("prospect=new-0");
    const { container, unmount } = render(<RecruitmentPage />);
    expect(container.children[0]).toHaveClass(
      "fr:flex-1",
      "fr:max-w-pane-narrow",
    );
    expect(container.children[0]).not.toHaveClass("fr:w-pane-narrow");
    unmount();

    // Before the list can say whether it holds them, the stand-in takes
    // the prospect's width, so nothing jumps when they arrive.
    state.params = new URLSearchParams("prospect=nobody");
    const loading = render(<RecruitmentPage />).container;
    expect(loading.children[0]).toHaveClass("fr:max-w-pane-narrow");
    expect(loading.children[1]).toHaveClass("fr:flex-1");
    expect(loading.children[1]).not.toHaveClass("fr:w-side-pane");
  });

  it("lets the list fill beside a code, so no band is left on the right", async () => {
    state.permissions = [...EXEC, "rush:manage"];
    const { container } = render(<RecruitmentPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Sign-ups" }));
    await userEvent.click(screen.getByRole("button", { name: "quad-table" }));
    expect(
      screen.getByRole("region", { name: "Code quad-table" }),
    ).toBeInTheDocument();
    expect(container.children[0]).toHaveClass("fr:flex-1");
    expect(container.children[0]).not.toHaveClass("fr:max-w-pane-narrow");
  });

  it("reads the list again before saying someone it doesn't hold is gone", async () => {
    state.params = new URLSearchParams("prospect=nobody");
    render(<RecruitmentPage />);
    expect(
      screen.queryByText("This prospect isn't on the list any more."),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText("This prospect isn't on the list any more."),
    ).toBeInTheDocument();
  });
});

describe("The vote on bids' ways in (#7674)", () => {
  const RUNS = [...EXEC, "rush:run_vote"];
  const ready = () => within(column("Bid ready"));

  it("opens the vote its address names, for a voter Recruitment is shut to", () => {
    state.permissions = [];
    state.params = new URLSearchParams("vote=v1");
    render(<RecruitmentPage />);
    expect(screen.getByRole("region", { name: "Vote v1" })).toBeInTheDocument();
    expect(state.readsVote).not.toHaveBeenCalled();
  });

  it("offers Start a vote beside Bid ready alone, to whoever runs votes", () => {
    state.permissions = RUNS;
    const { unmount } = render(<RecruitmentPage />);
    // One in the page, and it is in Bid ready's column.
    expect(
      screen.getAllByRole("button", { name: "Start a vote" }),
    ).toHaveLength(1);
    expect(
      ready().getByRole("button", { name: "Start a vote" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Bid vote")).toBeNull();
    unmount();

    state.permissions = EXEC;
    render(<RecruitmentPage />);
    expect(screen.queryByRole("button", { name: "Start a vote" })).toBeNull();
  });

  it("has two ways to a vote that is running: the row over the page, and Bid ready's link", async () => {
    state.running = rushBidVoteFixture();
    render(<RecruitmentPage />);
    expect(screen.queryByRole("button", { name: "Start a vote" })).toBeNull();
    await userEvent.click(ready().getByRole("button", { name: "Bid vote" }));
    // The prospect beside the list doesn't stay in the vote's address.
    const address = { vote: "v1", prospect: null };
    expect(state.pushAddress).toHaveBeenCalledWith(address);

    state.pushAddress.mockClear();
    await userEvent.click(
      screen
        .getAllByRole("button", { name: /^Bid vote/ })
        .find((button) => !column("Bid ready").contains(button))!,
    );
    expect(state.pushAddress).toHaveBeenCalledWith(address);
  });

  it("keeps the row over the List too", () => {
    state.running = rushBidVoteFixture();
    state.layout = "list";
    render(<RecruitmentPage />);
    expect(
      screen.getByRole("button", { name: /^Bid vote/ }),
    ).toBeInTheDocument();
  });

  it("doesn't ask for a vote without the page's own access, or with Recruitment off", () => {
    state.permissions = ["rush:run_vote"];
    render(<RecruitmentPage />);
    cleanup();
    state.permissions = RUNS;
    state.rushOn = false;
    render(<RecruitmentPage />);
    expect(state.readsVote).not.toHaveBeenCalledWith(true);
  });
});
