import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localIsoDate } from "@repo/formatting";
import {
  rushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "@repo/hooks";
import {
  rushCandidateFixture,
  RUSH_STAGE_STAMP,
  rushStageFixture,
} from "@repo/hooks/rush-fixtures";
import { nothingMatchesLine } from "@repo/validation";
import { ProspectDetails } from "./prospect-details";

/**
 * A prospect's details, at the foot of their page: each row's write, the
 * sign-up form's answers, and every write gone under a paid-write hold.
 */

const state = vi.hoisted(() => ({
  setOwner: vi.fn(),
  rate: vi.fn(),
  changeTags: vi.fn(),
  createTag: vi.fn(),
  form: null as unknown,
  formError: null as Error | null,
  confirmReferrer: vi.fn(),
  notReferrer: vi.fn(),
}));

// The details' writes come from `@repo/hooks/rush-prospect-side`, which
// imports them by subpath: each is mocked at its own path.
const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush-pipeline")>()),
  useSetRushOwner: () => ({ mutate: state.setOwner, isPending: false }),
  useRateRushCandidate: () => ({ mutate: state.rate, isPending: false }),
  useCreateRushTag: () => ({ mutate: state.createTag, isPending: false }),
  useSetRushCandidateTags: () => ({
    change: state.changeTags,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-interest-form", () => ({
  useCandidateForm: () => ({
    data: state.form,
    isPending: false,
    isError: state.formError !== null,
    error: state.formError,
    refetch: vi.fn(),
  }),
  useConfirmFormReferrer: () => ({
    mutate: state.confirmReferrer,
    isPending: false,
  }),
  useDismissFormReferrer: () => ({
    mutate: state.notReferrer,
    isPending: false,
  }),
}));

const MEMBER = [
  "members:view",
  "rush:view",
  "rush:add",
  "rush:notes",
  "rush:vote",
];
const RESULTS = [...MEMBER, "rush:view_results"];
const CHAIR = [...RESULTS, "rush:manage", "rush:bid"];

const TODAY = localIsoDate(new Date());

function stage(key: string, label: string, position: number, category = "met") {
  return rushStageFixture(
    key,
    label,
    category as RushStage["category"],
    position,
    RUSH_STAGE_STAMP,
  );
}

const STAGES = [
  stage("new", "New", 0, "new"),
  stage("met", "Met", 1, "met"),
  stage("engaged", "Engaged", 2, "engaged"),
  stage("closed", "Closed", 3, "closed"),
];

function tag(id: string, label: string): RushTag {
  return { id, chapter_id: "c1", label, created_at: "2026-11-01T12:00:00Z" };
}
const TAGS = [tag("t1", "Soccer"), tag("t2", "Wants to live in")];

function prospect(overrides: Partial<RushPipelineCandidate> = {}) {
  return rushCandidateFixture({
    stage: "engaged",
    created_by: "u2",
    created_by_name: "Cole Hartman",
    created_at: new Date().toISOString(),
    tag_ids: ["t1"],
    rating_average: 4.4,
    rating_count: 12,
    viewer_rating: 3,
    last_contact_on: TODAY,
    ...overrides,
  });
}

const onMove = vi.fn();
const MEMBERS = [
  { user_id: "me", display_name: "Finn Gallagher" },
  { user_id: "u2", display_name: "Cole Hartman" },
];

function renderDetails({
  permissions = MEMBER,
  candidate = prospect(),
  writable = true,
}: {
  permissions?: string[];
  candidate?: RushPipelineCandidate;
  writable?: boolean;
} = {}) {
  return render(
    <ProspectDetails
      candidate={candidate}
      stages={STAGES}
      tags={TAGS}
      access={rushPipelineAccess(permissions)}
      viewerId="me"
      members={MEMBERS}
      writable={writable}
      onMove={onMove}
    />,
  );
}

beforeEach(() => {
  state.form = null;
  state.formError = null;
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("ProspectDetails", () => {
  it("claims an unowned prospect, and a chair assigns anyone", async () => {
    const user = userEvent.setup();
    const { unmount } = renderDetails();
    await user.click(screen.getByRole("button", { name: "Claim" }));
    expect(state.setOwner).toHaveBeenCalledWith(
      {
        candidateId: "p1",
        ownerId: "me",
        ownerName: "Finn Gallagher",
        onlyIfUnowned: true,
      },
      expect.anything(),
    );
    unmount();

    renderDetails({ permissions: CHAIR });
    await user.click(
      screen.getByRole("button", { name: /Owner of Owen Bradley/ }),
    );
    await user.click(
      (await screen.findAllByRole("option", { name: /Cole Hartman/ }))[0]!,
    );
    expect(state.setOwner).toHaveBeenLastCalledWith(
      {
        candidateId: "p1",
        ownerId: "u2",
        ownerName: "Cole Hartman",
        onlyIfUnowned: true,
      },
      expect.anything(),
    );
  });

  it("offers no Claim when the viewer isn't a member the roster names", () => {
    render(
      <ProspectDetails
        candidate={prospect()}
        stages={STAGES}
        tags={TAGS}
        access={rushPipelineAccess(MEMBER)}
        viewerId="me"
        members={MEMBERS.filter((member) => member.user_id !== "me")}
        writable
        onMove={onMove}
      />,
    );
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
  });

  it("names a former member who still owns them in the chair's picker", () => {
    renderDetails({
      permissions: CHAIR,
      candidate: prospect({ owner_id: "gone", owner_name: "Sam Reyes" }),
    });
    expect(
      screen.getByRole("button", { name: /Owner of Owen Bradley/ }),
    ).toHaveTextContent("Sam Reyes");
  });

  it("offers no Claim on a prospect linked to the viewer", () => {
    renderDetails({ candidate: prospect({ user_id: "me" }) });
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
  });

  it("draws no tag Add without rush:notes", () => {
    renderDetails({
      permissions: MEMBER.filter((key) => key !== "rush:notes"),
    });
    expect(screen.getByText("Soccer")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add a tag/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Soccer" })).toBeNull();
  });

  it("says a refused claim in plain words, in an error toast", async () => {
    const user = userEvent.setup();
    state.setOwner.mockImplementation(
      (_input: unknown, options: { onError: (error: unknown) => void }) =>
        options.onError({ status: 409 }),
    );
    renderDetails();
    await user.click(screen.getByRole("button", { name: "Claim" }));
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error", line: expect.any(String) }),
      ),
    );
  });

  it("rates with a star", async () => {
    const user = userEvent.setup();
    renderDetails({ permissions: RESULTS });
    await user.click(screen.getByRole("button", { name: "5 of 5" }));
    expect(state.rate).toHaveBeenCalledWith(
      { candidateId: "p1", rating: 5 },
      expect.anything(),
    );
  });

  it("adds and removes tags, and a chair creates one", async () => {
    const user = userEvent.setup();
    renderDetails({ permissions: CHAIR });
    await user.click(screen.getByRole("button", { name: "Remove Soccer" }));
    expect(state.changeTags).toHaveBeenCalledWith(
      { candidateId: "p1", remove: "t1" },
      expect.anything(),
    );
    await user.click(
      screen.getByRole("button", { name: "Add a tag to Owen Bradley" }),
    );
    await user.click(
      await screen.findByRole("option", { name: "Wants to live in" }),
    );
    expect(state.changeTags).toHaveBeenLastCalledWith(
      { candidateId: "p1", add: "t2" },
      expect.anything(),
    );
    await user.click(
      screen.getByRole("button", { name: "Add a tag to Owen Bradley" }),
    );
    await user.type(
      await screen.findByPlaceholderText("Find or create a tag"),
      "Legacy",
    );
    await user.click(screen.getByRole("option", { name: "Create “Legacy”" }));
    expect(state.createTag).toHaveBeenCalledWith("Legacy", expect.anything());
  });

  it.each([
    ["athlete", nothingMatchesLine("athlete")],
    ["soccer", "Already added"],
  ])("says so when a search leaves no tag to add: %s", async (typed, says) => {
    const user = userEvent.setup();
    renderDetails({ permissions: MEMBER });
    await user.click(
      screen.getByRole("button", { name: "Add a tag to Owen Bradley" }),
    );
    await user.type(
      await screen.findByPlaceholderText("Find or create a tag"),
      typed,
    );
    expect(screen.queryAllByRole("option")).toEqual([]);
    expect(screen.getByText(says)).toBeInTheDocument();
  });

  it("shows the sign-up form's answers for a prospect who signed up", () => {
    state.form = {
      submitted_at: new Date().toISOString(),
      email: "owen@example.edu",
      first_name: "Owen",
      last_name: "Bradley",
      preferred_name: null,
      class_year: 2029,
      phone: null,
      source_label: "Quad table",
      referrer_text: "Adrian",
      referrer_suggestion: null,
      answers: [{ question: "Major", answer: "Finance" }],
    };
    renderDetails({
      candidate: prospect({ origin: "pnm", created_by_name: null }),
    });
    const form = screen
      .getByRole("heading", { name: "From the sign-up form" })
      .closest<HTMLElement>(".ui-section-header-frame")!.parentElement!;
    expect(within(form).getByText("2029")).toBeInTheDocument();
    expect(within(form).getByText("Finance")).toBeInTheDocument();
    expect(
      within(form).getByRole("link", { name: "owen@example.edu" }),
    ).toHaveAttribute("href", "mailto:owen@example.edu");
  });

  const matched = (overrides: Record<string, unknown> = {}) => ({
    email: "owen@example.edu",
    class_year: null,
    phone: null,
    answers: [],
    referrer_text: "Colby H",
    referrer_suggestion: { user_id: "u2", display_name: "Cole Hartman" },
    referrer_confirmed: false,
    ...overrides,
  });

  it("asks whether the member the form matched referred them (#5985)", async () => {
    const user = userEvent.setup();
    state.form = matched();
    renderDetails({ candidate: prospect({ origin: "pnm" }) });
    expect(screen.getByText("Cole Hartman")).toBeInTheDocument();
    expect(screen.getByText("“Colby H”")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "Confirm Cole Hartman referred them",
      }),
    );
    expect(state.confirmReferrer).toHaveBeenCalledWith("p1");
    await user.click(screen.getByRole("button", { name: /^Not them:/ }));
    expect(state.notReferrer).toHaveBeenCalledWith("p1");
  });

  it("says a confirmed referrer with the check, and lets a wrong yes be taken back", async () => {
    const user = userEvent.setup();
    state.form = matched({ referrer_confirmed: true });
    renderDetails({ candidate: prospect({ origin: "pnm" }) });
    expect(
      screen.getByRole("button", { name: "Confirmed" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("“Colby H”")).toBeNull();
    expect(screen.queryByRole("button", { name: /referred them/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Not them:/ }));
    expect(state.notReferrer).toHaveBeenCalledWith("p1");
  });

  it("only names the matched member to a role that can't answer, or under a hold", () => {
    state.form = matched();
    const { unmount } = renderDetails({
      permissions: ["members:view", "rush:view"],
      candidate: prospect({ origin: "pnm" }),
    });
    expect(screen.getByText("Cole Hartman")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /referred them/ })).toBeNull();
    unmount();
    renderDetails({ writable: false, candidate: prospect({ origin: "pnm" }) });
    expect(screen.queryByRole("button", { name: /referred them/ })).toBeNull();
  });

  it("shows the form of someone added by hand once a sign-up is merged into them", () => {
    state.form = null;
    const { unmount } = renderDetails();
    expect(
      screen.queryByRole("heading", { name: "From the sign-up form" }),
    ).toBeNull();
    unmount();
    state.form = matched({ class_year: 2029 });
    renderDetails();
    expect(
      screen.getByRole("heading", { name: "From the sign-up form" }),
    ).toBeInTheDocument();
    expect(screen.getByText("2029")).toBeInTheDocument();
  });

  it("says a form that didn't load only for a prospect who signed up", () => {
    state.form = undefined;
    state.formError = new Error("offline");
    const { unmount } = renderDetails();
    expect(screen.queryByText("Couldn't load the sign-up form")).toBeNull();
    unmount();
    renderDetails({ candidate: prospect({ origin: "pnm" }) });
    expect(
      screen.getByText("Couldn't load the sign-up form"),
    ).toBeInTheDocument();
  });

  it("takes every write away under a paid-write hold", () => {
    renderDetails({
      permissions: CHAIR,
      writable: false,
    });
    expect(screen.queryByRole("button", { name: /Owner of/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
    expect(screen.queryByRole("button", { name: "5 of 5" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Soccer" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Add a tag/ })).toBeNull();
    expect(screen.getByText("You rated 3 of 5")).toBeInTheDocument();
  });
});
