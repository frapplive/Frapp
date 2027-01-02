import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useReducer, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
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
import { Link } from "@repo/ui/web/page-move";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { recordAt } from "../shell/opens-as";
import { PLACE_PATHS, prospectAddress } from "../shell/pages";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { SIGNUP_FORM_ADDRESS } from "./recruitment-address";
import { RecruitmentPage } from "./recruitment-page";
import { RecruitmentRecord } from "./recruitment-record";

/**
 * Recruitment's page in the new look, step 3G1 (#7360): the header, the
 * Board (R14Board) from the pipeline read, its search, a drag that moves a
 * stage, a move to Closed that asks why, and the lines a member without the
 * module, the role or any prospects sees. Then 3G1b to 3G4 (#7472 to #7475):
 * the Filter button and its chips, the List and the closed list behind the
 * header's count, and what opens over them. The List, the prospect's pane, a
 * code's card and the vote have specs of their own; here they are stand-ins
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
  setLayout: vi.fn(),
  add: vi.fn(),
  /** Draws the page again on what its read answers now. */
  readAgain: () => {},
  permitted: () => ({
    data: state.permissions ? { permissions: state.permissions } : undefined,
    isError: false,
    refetch: vi.fn(),
  }),
  chapter: () => ({
    data: { org_archetype: "ifc", vocabulary: state.vocabulary },
  }),
  settings: undefined as unknown,
  form: () => ({
    data: state.settings,
    isEnabled: true,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  updateForm: vi.fn(),
  saveForm: vi.fn(),
  running: undefined as unknown,
  readsVote: vi.fn(),
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("./bid-vote-page", () => ({
  BidVotePage: (props: { voteId: string }) => (
    <Pane aria-label={`Vote ${props.voteId}`}>
      <PaneHeader title="The vote" />
    </Pane>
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
  }) => (
    <ul aria-label="List stand-in" data-closed={String(props.closed)}>
      {props.candidates.map((c) => (
        <li key={c.id}>
          <Link href={prospectAddress(c.id)}>{c.display_name}</Link>
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("./prospect-pane", () => ({
  ProspectPane: (props: { candidate: { display_name: string } }) => (
    <Pane aria-label={`Pane for ${props.candidate.display_name}`}>
      <PaneHeader title={props.candidate.display_name} />
    </Pane>
  ),
}));
vi.mock("./form-code", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  FormCodeCard: (props: { path: string }) => <p>{props.path}</p>,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useInterestFormSettings: () => state.form(),
  useUpdateInterestForm: () => ({
    mutate: state.updateForm,
    isPending: false,
  }),
  useAddInterestFormLabel: () => ({ mutate: vi.fn(), isPending: false }),
  useCurrentChapter: () => state.chapter(),
  useMyPermissions: () => state.permitted(),
  useRushPipeline: () => {
    const [, again] = useReducer((times: number) => times + 1, 0);
    useEffect(() => {
      state.readAgain = again;
    }, []);
    return {
      data: state.pipeline,
      isError: false,
      isFetching: false,
      fetchStatus: "idle",
      refetch: () => Promise.resolve(),
    };
  },
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-interest-form", async (importOriginal) => {
  const write = () => ({ mutateAsync: state.saveForm, isPending: false });
  return {
    ...(await importOriginal<object>()),
    useInterestFormSettings: () => state.form(),
    useInterestFormQuestions: (settings?: {
      form?: { questions: unknown[] } | null;
    }) => settings?.form?.questions ?? [],
    useUpdateInterestForm: write,
    useAddInterestFormLabel: write,
    useRemoveInterestFormLabel: write,
    useReplaceInterestForm: write,
  };
});
// The marks, the move and the add are read inside `@repo/hooks`, past a
// barrel mock.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
  useMyPermissions: () => state.permitted(),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => state.chapter(),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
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
  useAddRushProspect: () => ({ mutateAsync: state.add, isPending: false }),
}));
vi.mock("@repo/hooks/list-layout", () => ({
  useListLayout: () => {
    const [layout, setLayout] = useState(state.layout);
    return [
      layout,
      (next: "grid" | "list") => {
        state.setLayout(next);
        setLayout(next);
      },
    ];
  },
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

/** Recruitment at `/rush?<search>`, and what it opens over itself. */
const draw = (
  search = "",
  options: Partial<Parameters<typeof inShell>[0]> = {},
) =>
  inShell({
    at: `${PLACE_PATHS.recruitment}${search && "?"}${search}`,
    draw: ({ address }) =>
      recordAt(address) ? <RecruitmentRecord /> : <RecruitmentPage />,
    ...options,
  });
const press = (name: string | RegExp, role: "button" | "link" = "button") =>
  userEvent.click(screen.getByRole(role, { name }));
const openView = (name: string) =>
  userEvent.click(screen.getByRole("tab", { name }));
/** What opened, by the name of its pane. */
const opened = (name: string) => screen.getByRole("region", { name });
/** Recruitment's own header, whatever is over it. */
const place = () => screen.getByRole("heading", { name: "Rush" });
const list = () => screen.getByRole("list", { name: "List stand-in" });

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

const question = (id: string, title: string) => ({
  id,
  type: "short_answer",
  title,
  required: false,
});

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
  state.setLayout = vi.fn();
  state.add = vi.fn(async () => prospect("new-0"));
  state.settings = {
    offered: true,
    form: {
      id: "f1",
      slug: "k3mz8qpt2a",
      path: "/f/k3mz8qpt2a",
      is_open: true,
      blurb: null,
      questions: [question("q1", "Major"), question("q2", "Hometown")],
      ask_referrer: false,
      updated_at: "2026-11-01T12:00:00Z",
    },
    labels: [
      { id: "l1", label: "quad-table", path: "/f/k3mz8qpt2a?src=quad-table" },
    ],
  };
  state.updateForm = vi.fn();
  state.saveForm = vi.fn(async () => ({}));
  state.running = null;
  state.readsVote = vi.fn();
});
afterEach(cleanup);

describe("Recruitment's board (R14Board)", () => {
  it("draws a column per working stage with its count, and the header's open and closed", () => {
    draw();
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
    draw();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Intake",
    );
  });

  it("says one thing on a card, due before quiet", () => {
    state.pipeline = {
      ...bigPipeline(),
      candidates: [
        prospect("due", {
          display_name: "Owen Tran",
          follow_up_on: TODAY,
        }),
        prospect("quiet", {
          display_name: "Marcus Lin",
          created_at: `${daysAgo(30)}T12:00:00`,
        }),
      ],
    };
    draw();
    const owen = screen.getByText("Owen Tran").closest("li")!;
    expect(
      within(owen).getByRole("link", { name: "Owen Tran, Follow up today" }),
    ).toBeInTheDocument();
    const marcus = screen.getByText("Marcus Lin").closest("li")!;
    expect(
      within(marcus).getByRole("link", {
        name: "Marcus Lin, No contact logged yet",
      }),
    ).toBeInTheDocument();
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
    draw();
    const owen = screen.getByText("Owen Tran").closest("li")!;
    expect(
      within(owen).getByRole("link", { name: /, Possible duplicate$/ }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /, Possible duplicate$/ }),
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
    draw();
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
    draw();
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
    draw();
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
    expect(shown().over).toBeNull();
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
    draw();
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
    draw();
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
    draw();
    expect(column("Bid given")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Mark joined/ })).toBeNull();
    cleanup();
    state.permissions = [...EXEC, "rush:bid"];
    state.hold = "Read only";
    draw();
    expect(screen.queryByRole("button", { name: /^Mark joined/ })).toBeNull();
  });

  it("lets nobody drag or add in a chat only chapter, and says Read only (#8877)", () => {
    state.hold = "Read only";
    state.chatOnly = true;
    draw();
    expect(screen.queryByRole("button", { name: /^New / })).toBeNull();
    expect(screen.getByText("Read only")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")[0]).toHaveAttribute(
      "draggable",
      "false",
    );
  });

  it("doesn't let a card drag without rush:add", async () => {
    state.permissions = ["members:view", "rush:view"];
    draw();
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
    draw();
    expect(screen.getByText(EMPTY_PLACES.recruitment.line)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New prospect" }),
    ).toBeInTheDocument();
    expect(within(column("Bid ready")).getByText("0")).toBeInTheDocument();
    expect(screen.getByText("0 open")).toBeInTheDocument();
  });

  it("says why there's nothing for a role without rush:view, and with the module off", () => {
    state.permissions = ["members:view"];
    draw();
    expect(
      screen.getByText("Your role can't see the rush list."),
    ).toBeInTheDocument();
    cleanup();
    state.permissions = EXEC;
    state.rushOn = false;
    draw();
    expect(
      screen.getByText("Rush is off for this chapter."),
    ).toBeInTheDocument();
  });

  it("offers Sign-ups to every viewer, and its changes only to whoever manages recruitment", async () => {
    draw();
    await userEvent.click(screen.getByRole("tab", { name: "Sign-ups" }));
    expect(
      screen.getByRole("link", { name: "Quad table" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Take sign-ups" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New code" })).toBeNull();
    cleanup();
    state.permissions = [...EXEC, "rush:manage"];
    draw();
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
  /** A question's row, on the form. */
  const asked = (title: string) =>
    screen.getByRole("button", { name: new RegExp(`^${title}`) });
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
    draw();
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
    draw();
    await userEvent.click(screen.getByRole("tab", { name: "Summary" }));
    await press("Graham Tse", "link");
    expect(spotOf(opened("Pane for Graham Tse"))).toBe("side");
    cleanup();
    state.permissions = EXEC.filter((key) => key !== "rush:view_results");
    draw();
    await userEvent.click(screen.getByRole("tab", { name: "Summary" }));
    expect(screen.queryByText("Top rated")).toBeNull();
  });

  it("draws the form, its codes and today's sign-ups, and opens a code at the side", async () => {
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
    draw();
    await userEvent.click(screen.getByRole("tab", { name: "Sign-ups" }));
    expect(
      screen.getByRole("switch", { name: "Take sign-ups" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen
        .getByRole("link", { name: "Questions" })
        .closest("[role=listitem]"),
    ).toHaveTextContent("2");
    expect(screen.getByRole("link", { name: "Owen Tran" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Old Signup" })).toBeNull();
    await press("Main link", "link");
    expect(opened("Main link")).toHaveTextContent("/f/k3mz8qpt2a");
    await press("Quad table", "link");
    expect(opened("Quad table")).toHaveTextContent(
      "/f/k3mz8qpt2a?src=quad-table",
    );
    expect(spotOf(opened("Quad table"))).toBe("side");
    await userEvent.click(
      screen.getByRole("switch", { name: "Take sign-ups" }),
    );
    expect(state.updateForm).toHaveBeenCalledWith(
      { is_open: false },
      expect.anything(),
    );
    // Back closes the code alone.
    await goBack();
    expect(screen.queryByRole("region", { name: "Main link" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Quad table" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Sign-ups" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("opens Questions in the middle, with Sign-ups at the side", async () => {
    state.permissions = [...EXEC, "rush:manage"];
    draw();
    await openView("Sign-ups");
    await press("Questions", "link");
    expect(spotOf(asked("Major"))).toBe("middle");
    expect(spotOf(screen.getByRole("link", { name: "Questions" }))).toBe(
      "side",
    );
    await press("Back to Rush");
    await waitFor(() => expect(spotOf(place())).toBe("middle"));
    expect(screen.queryByRole("button", { name: /^Major/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Questions" })).toBeVisible();
  });

  it("opens a question over the form, and its arrow and Back go to the form", async () => {
    state.permissions = [...EXEC, "rush:manage"];
    draw("view=signups&form=1");
    await userEvent.click(asked("Major"));
    const field = () => screen.getByRole("textbox", { name: "Question" });
    expect(field()).toHaveValue("Major");
    expect(spotOf(field())).toBe("middle");
    expect(shown().address).toBe("/rush?view=signups&form=1&question=q1");
    await press("Back to Sign-up form");
    await waitFor(() => expect(asked("Hometown")).toBeVisible());
    expect(shown().address).toBe(SIGNUP_FORM_ADDRESS);
    expect(asked("Major")).toHaveFocus();

    await userEvent.click(asked("Hometown"));
    expect(field()).toHaveValue("Hometown");
    await goBack();
    expect(asked("Major")).toBeVisible();

    await press("Add a question");
    expect(field()).toHaveValue("");
    await userEvent.type(field(), "Interests");
    await press("Back to Sign-up form");
    await waitFor(() => expect(asked("Major")).toBeVisible());
    expect(state.saveForm).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("button", { name: "Add a question" }),
    ).toHaveFocus();
  });

  it("stays on the question its address names, whose arrow is the form's", async () => {
    state.permissions = [...EXEC, "rush:manage"];
    draw("view=signups&form=1&question=q2");
    expect(screen.getByRole("textbox", { name: "Question" })).toHaveValue(
      "Hometown",
    );
    await press("Back to Sign-up form");
    await waitFor(() => expect(asked("Hometown")).toBeVisible());
    await press("Back to Rush");
    await waitFor(() => expect(spotOf(place())).toBe("middle"));
    expect(shown().address).toBe("/rush?view=signups");
  });

  it("opens Questions only for a role that manages recruitment", async () => {
    state.permissions = EXEC;
    state.pipeline = bigPipeline();
    draw();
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
    draw();
    await userEvent.click(screen.getByRole("tab", { name: "Sign-ups" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Give to recruiters" }),
    );
    expect(within(list()).getByText("Owen Tran")).toBeInTheDocument();
    expect(within(list()).queryByText("Taken One")).toBeNull();
    await goBack();
    expect(
      screen.getByRole("button", { name: "Give to recruiters" }),
    ).toBeInTheDocument();
  });

  it("says when the chapter isn't offered a form", async () => {
    state.permissions = [...EXEC, "rush:manage"];
    state.settings = { offered: false, form: null, labels: [] };
    draw();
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
    const { unmount } = draw();
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
    unmount();
    state.pipeline = { ...bigPipeline(), candidates: [] };
    draw();
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
  });

  it("drops words typed while it loaded when nobody is on the page", async () => {
    state.pipeline = undefined;
    draw();
    await userEvent.type(screen.getByRole("searchbox"), "cas");
    state.pipeline = { ...bigPipeline(), candidates: [] };
    act(() => state.readAgain());
    expect(screen.queryByText("No prospects match.")).toBeNull();
  });

  it("leads the page with Search and Filter in a phone's window, once each", () => {
    draw("", { form: "rail" });
    const header = screen.getByRole("heading", { level: 1 }).closest("header");
    const filter = screen.getByRole("button", { name: "Filter" });
    expect(header).not.toContainElement(filter);
    expect(header).not.toContainElement(screen.getByRole("searchbox"));
  });

  it("draws one Filter button and no chips at rest", () => {
    draw();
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
    draw();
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
    draw("view=follow-up");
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
    inShell({
      at: "/documents",
      wrapper: ({ children }) => (
        <FrappClientProvider client={client} userId="me" chapterId="chapter-a">
          {children}
        </FrappClientProvider>
      ),
      draw: ({ address }) =>
        address === "/documents" ? (
          <>
            <Link href="/rush">Recruitment</Link>
            <Link href="/rush?view=follow-up">Your follow-ups</Link>
          </>
        ) : (
          <RecruitmentPage />
        ),
    });
    await press("Recruitment", "link");
    await userEvent.type(screen.getByRole("searchbox"), "mar");
    await goBack();
    await press("Recruitment", "link");
    expect(screen.getByRole("searchbox")).toHaveValue("mar");
    await goBack();
    await press("Your follow-ups", "link");
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByText("Owen Tran")).toBeInTheDocument();
    dropAllKeptDrafts();
  });

  it("names Summary and Sign-ups in the address, and Back takes them off", async () => {
    draw();
    await openView("Summary");
    expect(shown().address).toBe("/rush?view=summary");
    await openView("Sign-ups");
    expect(shown().address).toBe("/rush?view=signups");
    await openView("List");
    expect(shown().address).toBe(PLACE_PATHS.recruitment);
    expect(list()).toBeInTheDocument();
    await goBack();
    expect(screen.getByRole("tab", { name: "Sign-ups" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await goBack();
    expect(screen.getByRole("tab", { name: "Summary" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("opens on the view its address names, and finds it again behind a prospect", async () => {
    draw("view=summary");
    const summary = () => screen.getByRole("tab", { name: "Summary" });
    expect(summary()).toHaveAttribute("aria-selected", "true");
    cleanup();
    draw("view=signups&prospect=new-0", { form: "narrow" });
    await press("Back to Rush");
    await waitFor(() => expect(spotOf(place())).toBe("middle"));
    expect(screen.getByRole("tab", { name: "Sign-ups" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("leaves the filters off for `?view=all`", () => {
    draw("view=all");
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
    draw();
    await pick(/^Owner/, "You");
    expect(within(list()).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list()).getByText("Prospect mine")).toBeInTheDocument();
  });

  it("clears every filter with Clear all", async () => {
    state.pipeline = owned();
    draw();
    await pick(/^Owner/, "You");
    await pick(/^Tag/, "Soccer");
    await userEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(
      screen.queryByRole("group", { name: "Filters on" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
    expect(within(column("New")).getAllByRole("listitem")).toHaveLength(2);
  });

  describe("of a link, and the member's own", () => {
    const on = () =>
      screen
        .queryAllByRole("button", { name: /^Remove filter/ })
        .map((chip) => chip.getAttribute("aria-label")!.slice(14));
    /** An address moves a beat after the press that moves it. */
    const shows = (...filters: string[]) =>
      waitFor(() => expect(on()).toEqual(filters));
    const drop = (filter: string) => press(`Remove filter ${filter}`);
    const OWN = "Owner: You";
    const JOINED = "Stage: Joined";
    const NOBODY = "Owner: No owner";
    const DUE = "Follow-up: Due for you";

    beforeEach(() => {
      state.permissions = [...EXEC, "rush:manage"];
      state.pipeline = {
        ...owned(),
        candidates: [
          ...owned().candidates,
          prospect("free", {
            origin: "pnm",
            sign_up: signedUp(new Date()),
            follow_up_on: TODAY,
            follow_up_user_id: "me",
          }),
          prospect("done", { stage: "bid_ready", bid_state: "accepted" }),
          prospect("shut", { stage: "closed", closed_reason: "withdrew" }),
        ],
      };
    });

    it("puts who joined over their own, and Back takes only that off", async () => {
      draw();
      await pick(/^Owner/, "You");
      await press("1 joined");
      await shows(OWN, JOINED);
      await goBack();
      await shows(OWN);
    });

    it("clears both with Clear all, and for good", async () => {
      draw();
      await pick(/^Owner/, "You");
      await press("1 joined");
      await press("Clear all");
      await shows();
      expect(shown().address).toBe(PLACE_PATHS.recruitment);
      await openView("Board");
      await shows();
    });

    it("drops one chip and keeps the other", async () => {
      draw();
      await pick(/^Owner/, "You");
      await press("1 joined");
      await drop(OWN);
      await shows(JOINED);
      await goBack();
      await shows();
      await pick(/^Owner/, "You");
      await press("1 joined");
      await drop(JOINED);
      await shows(OWN);
      expect(list()).toBeInTheDocument();
    });

    it("leaves who joined to their own on the Board", async () => {
      draw();
      await pick(/^Owner/, "You");
      await press("1 joined");
      await openView("Board");
      await shows(OWN);
    });

    it("holds those with no owner from Give to recruiters in every view after it", async () => {
      draw();
      await pick(/^Owner/, "You");
      await openView("Sign-ups");
      await press("Give to recruiters");
      await shows(NOBODY);
      await openView("Board");
      await shows(NOBODY);
      await openView("Summary");
      await openView("List");
      await shows(NOBODY);
      await drop(NOBODY);
      await shows();
    });

    it("looks at who is closed from there without their older filters", async () => {
      draw();
      await pick(/^Owner/, "You");
      await openView("Sign-ups");
      await press("Give to recruiters");
      await press("1 closed");
      await shows(NOBODY, "Stage: Closed");
    });

    it("gives their own back when they go Back from Give to recruiters", async () => {
      draw();
      await pick(/^Owner/, "You");
      await openView("Sign-ups");
      await press("Give to recruiters");
      await goBack();
      await goBack();
      await shows(OWN);
    });

    it("holds a link's follow-ups from Board to List, and takes the chip off", async () => {
      draw("view=follow-up");
      await shows(DUE);
      await openView("List");
      await shows(DUE);
      expect(within(list()).getAllByRole("listitem")).toHaveLength(1);
      await goBack();
      await shows(DUE);
      await drop(DUE);
      await shows();
      expect(shown().address).toBe(PLACE_PATHS.recruitment);
    });
  });

  it("drops a tag's filter once the chapter deletes the tag", async () => {
    state.pipeline = owned();
    draw();
    await pick(/^Tag/, "Soccer");
    expect(within(column("New")).getAllByRole("listitem")).toHaveLength(1);
    state.pipeline = {
      ...owned(),
      tags: [],
      candidates: owned().candidates.map((c) => ({ ...c, tag_ids: [] })),
    };
    act(() => state.readAgain());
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
    draw();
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
    draw();
    expect(screen.getByText(EMPTY_PLACES.recruitment.line)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New prospect" }),
    ).toBeInTheDocument();
  });

  it("lists only the open prospects", () => {
    state.layout = "list";
    draw();
    expect(within(list()).getAllByRole("listitem")).toHaveLength(64);
    expect(list()).toHaveAttribute("data-closed", "false");
  });

  it("shows the closed from the header's count, and Back is the board again", async () => {
    draw();
    await press("3 closed");
    expect(within(list()).getAllByRole("listitem")).toHaveLength(3);
    await goBack();
    expect(within(column("New")).getAllByRole("listitem")).toHaveLength(20);
    expect(
      screen.queryByRole("group", { name: "Filters on" }),
    ).not.toBeInTheDocument();
    expect(state.setLayout).not.toHaveBeenCalled();
  });

  it("shows the ones who joined from the header's count, and Back takes that off", async () => {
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
    draw();
    expect(within(list()).queryByText("Nolan Fitch")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "1 joined" }));
    const names = within(
      screen.getByRole("list", { name: "List stand-in" }),
    ).getAllByRole("listitem");
    expect(names.map((item) => item.textContent)).toEqual(["Nolan Fitch"]);
    await goBack();
    expect(within(list()).getByText("Owen Tran")).toBeInTheDocument();
    expect(within(list()).queryByText("Nolan Fitch")).toBeNull();
  });

  it("shows the closed list with its reasons once Stage is Closed", async () => {
    state.layout = "list";
    draw();
    await userEvent.click(screen.getByRole("button", { name: "3 closed" }));
    expect(within(list()).getAllByRole("listitem")).toHaveLength(3);
    expect(list()).toHaveAttribute("data-closed", "true");
    expect(
      screen.getByRole("button", { name: "Remove filter Stage: Closed" }),
    ).toBeInTheDocument();
  });
});

describe("A prospect over Recruitment (3G3 and 3G4, #7474 and #7475)", () => {
  it("opens at the side from a row, and another in its place", async () => {
    state.layout = "list";
    draw();
    await press("Prospect new-0", "link");
    expect(spotOf(opened("Pane for Prospect new-0"))).toBe("side");
    expect(spotOf(place())).toBe("middle");
    await press("Prospect new-1", "link");
    expect(spotOf(opened("Pane for Prospect new-1"))).toBe("side");
    await press(/^Close/);
    await waitFor(() => expect(shown().over).toBeNull());
    expect(shown().address).toBe(PLACE_PATHS.recruitment);
  });

  it("opens from a board card's name", async () => {
    draw();
    await userEvent.click(
      within(column("Met")).getByRole("link", { name: /^Prospect met-0, / }),
    );
    expect(opened("Pane for Prospect met-0")).toBeInTheDocument();
  });

  it("is as far down and across as it was left, once it is gone back to", async () => {
    const tall = vi
      .spyOn(Element.prototype, "clientHeight", "get")
      .mockReturnValue(600);
    const wide = vi
      .spyOn(Element.prototype, "clientWidth", "get")
      .mockReturnValue(760);
    draw();
    const board = () => column("Met").parentElement!;
    board().scrollTop = 900;
    board().scrollLeft = 300;
    fireEvent.scroll(board());
    await openView("List");
    await openView("Board");
    expect(board().scrollTop).toBe(900);
    expect(board().scrollLeft).toBe(300);
    tall.mockRestore();
    wide.mockRestore();
  });

  it("scrolls the board to the card that opening it put out of view", async () => {
    const watching = new Map<Element, () => void>();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private changed: () => void) {}
        observe(node: Element) {
          if (node.matches(":has([data-column])")) {
            watching.set(node, this.changed);
          }
        }
        unobserve() {}
        disconnect() {}
      },
    );
    const rects = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        return this.matches("[data-column]")
          ? new DOMRect(900, 0, 220, 60)
          : new DOMRect(0, 0, 760, 600);
      });
    draw();
    await userEvent.click(
      within(column("Bid ready")).getByRole("link", {
        name: /^Prospect bid_ready-0, /,
      }),
    );
    const board = column("Bid ready").parentElement!;
    vi.spyOn(board, "clientWidth", "get").mockReturnValue(760);
    act(() => watching.get(board)!());
    expect(board.scrollLeft).toBe(360);
    // As wide as it was, it stays where the member has scrolled it since.
    board.scrollLeft = 0;
    act(() => watching.get(board)!());
    expect(board.scrollLeft).toBe(0);
    rects.mockRestore();
    vi.unstubAllGlobals();
  });

  it("opens the one New prospect just added, over the page it was pressed on", async () => {
    state.pipeline = { ...bigPipeline(), candidates: [prospect("new-0")] };
    draw();
    await press("New prospect");
    const box = screen.getByRole("dialog");
    await userEvent.type(within(box).getByLabelText(/Name/), "Casey Roe");
    await userEvent.click(
      within(box).getByRole("button", { name: /^Add|^Save|^Create/ }),
    );
    await waitFor(() =>
      expect(spotOf(opened("Pane for Prospect new-0"))).toBe("side"),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(spotOf(place())).toBe("middle");
    await goBack();
    expect(shown()).toMatchObject({
      address: PLACE_PATHS.recruitment,
      over: null,
    });
  });

  it("goes back to the page outside Recruitment it was opened from", async () => {
    inShell({
      at: "/chat?channel=c1",
      draw: ({ address }) =>
        recordAt(address)?.kind === "prospect" ? (
          <RecruitmentRecord />
        ) : (
          <Pane>
            <PaneHeader title="general" />
            <Link href={prospectAddress("new-0")}>Their card</Link>
          </Pane>
        ),
    });
    await press("Their card", "link");
    expect(spotOf(opened("Pane for Prospect new-0"))).toBe("side");
    await press(/^Close/);
    await waitFor(() =>
      expect(shown()).toMatchObject({
        address: "/chat?channel=c1",
        over: null,
      }),
    );
  });

  it("takes the page in a narrow window, with a way back to the list", async () => {
    draw("prospect=new-0", { form: "narrow" });
    expect(spotOf(place())).toBeNull();
    await press("Back to Rush");
    await waitFor(() => expect(spotOf(place())).toBe("middle"));
  });

  it("reads the list again before saying someone it doesn't hold is gone", async () => {
    draw("prospect=nobody");
    expect(
      screen.queryByText("This prospect isn't on the list any more."),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText("This prospect isn't on the list any more."),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Prospect" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Prospect" })).not.toHaveClass(
      "fr:sr-only",
    );
  });
});

describe("The vote on bids' ways in (#7674)", () => {
  const RUNS = [...EXEC, "rush:run_vote"];
  const ready = () => within(column("Bid ready"));

  it("opens the vote its address names, for a voter Recruitment is shut to", () => {
    state.permissions = [];
    draw("vote=v1");
    expect(opened("Vote v1")).toBeInTheDocument();
    expect(state.readsVote).not.toHaveBeenCalledWith(true);
  });

  it("offers Start a vote beside Bid ready alone, to whoever runs votes", () => {
    state.permissions = RUNS;
    const { unmount } = draw();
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
    draw();
    expect(screen.queryByRole("button", { name: "Start a vote" })).toBeNull();
  });

  it("opens a vote that is running from the card over the page", async () => {
    state.running = rushBidVoteFixture();
    draw();
    expect(screen.queryByRole("button", { name: "Start a vote" })).toBeNull();
    await press(/^Bid vote/, "link");
    // By itself, with nothing beside it, and back to where it was opened.
    expect(spotOf(opened("Vote v1"))).toBe("middle");
    expect(spotOf(place())).toBeNull();
    await press("Back to Rush");
    await waitFor(() => expect(spotOf(place())).toBe("middle"));
  });

  it("keeps the card over the List too", () => {
    state.running = rushBidVoteFixture();
    state.layout = "list";
    draw();
    expect(screen.getByRole("link", { name: /^Bid vote/ })).toBeInTheDocument();
  });

  it("doesn't ask for a vote without the page's own access, or with Recruitment off", () => {
    state.permissions = ["rush:run_vote"];
    draw();
    cleanup();
    state.permissions = RUNS;
    state.rushOn = false;
    draw();
    expect(state.readsVote).not.toHaveBeenCalledWith(true);
  });
});
