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
import { ProspectSide } from "./prospect-side";

/**
 * A prospect's side column in the new look (R14Prospect, #6457 step 3G4):
 * each row's write, the results a role without `rush:view_results` doesn't
 * see, the bid read only, and every write gone under a paid-write hold.
 */

const state = vi.hoisted(() => ({
  setOwner: vi.fn(),
  setFollowUp: vi.fn(),
  clearFollowUp: vi.fn(),
  rate: vi.fn(),
  vote: vi.fn(),
  changeTags: vi.fn(),
  createTag: vi.fn(),
  link: vi.fn(),
  notNamesake: vi.fn(),
  confirmReferrer: vi.fn(),
  notReferrer: vi.fn(),
  replace: vi.fn(),
  form: null as unknown,
  formRead: "done" as "done" | "pending" | "error",
  others: [] as unknown[],
}));

// The details' writes come from `@repo/hooks/rush-prospect-side`, which
// imports them by subpath: each is mocked at its own path.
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
  useSetRushFollowUp: () => ({ mutate: state.setFollowUp, isPending: false }),
  useClearRushFollowUp: () => ({
    mutate: state.clearFollowUp,
    isPending: false,
  }),
  useRateRushCandidate: () => ({ mutate: state.rate, isPending: false }),
  useCreateRushTag: () => ({ mutate: state.createTag, isPending: false }),
  useSetRushCandidateTags: () => ({
    change: state.changeTags,
    isPending: false,
  }),
  useRushPipeline: () => ({ data: { candidates: state.others } }),
}));
vi.mock("@repo/hooks/use-rush", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush")>()),
  useVoteRushCandidate: () => ({ mutate: state.vote, isPending: false }),
}));
vi.mock("@repo/hooks/use-interest-form", () => ({
  useCandidateForm: () => ({
    data: state.formRead === "done" ? state.form : undefined,
    isPending: state.formRead === "pending",
    isError: state.formRead === "error",
    error: state.formRead === "error" ? new Error("down") : null,
    refetch: vi.fn(),
  }),
  // The link's onLinked is the hook's own, as the real one holds it.
  useLinkFormNamesake: (options: { onLinked: (id: string) => void }) => ({
    mutate: (id: string) => state.link(id, options),
    isPending: false,
  }),
  useDismissFormNamesake: () => ({
    mutate: state.notNamesake,
    isPending: false,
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
vi.mock("@/lib/address/address", () => ({ replaceAddress: state.replace }));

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
    vote_count: 13,
    last_contact_on: TODAY,
    ...overrides,
  });
}

const onMove = vi.fn();
const MEMBERS = [
  { user_id: "me", display_name: "Finn Gallagher" },
  { user_id: "u2", display_name: "Cole Hartman" },
];

function renderSide({
  permissions = MEMBER,
  candidate = prospect(),
  writable = true,
}: {
  permissions?: string[];
  candidate?: RushPipelineCandidate;
  writable?: boolean;
} = {}) {
  return render(
    <ProspectSide
      candidate={candidate}
      stages={STAGES}
      tags={TAGS}
      access={rushPipelineAccess(permissions)}
      staleDays={7}
      today={TODAY}
      viewerId="me"
      members={MEMBERS}
      writable={writable}
      onMove={onMove}
    />,
  );
}

beforeEach(() => {
  state.form = null;
  state.formRead = "done";
  state.others = [];
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("ProspectSide", () => {
  it("moves the stage from its picker", async () => {
    const user = userEvent.setup();
    renderSide();
    await user.click(
      screen.getByRole("button", { name: /Stage of Owen Bradley/ }),
    );
    await user.click(await screen.findByRole("option", { name: "Met" }));
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }), [
      expect.objectContaining({ key: "met" }),
    ]);
  });

  it("claims an unowned prospect, and a chair assigns anyone", async () => {
    const user = userEvent.setup();
    const { unmount } = renderSide();
    await user.click(screen.getByRole("button", { name: "Claim" }));
    expect(state.setOwner).toHaveBeenCalledWith(
      { candidateId: "p1", ownerId: "me", ownerName: "Finn Gallagher" },
      expect.anything(),
    );
    unmount();

    renderSide({ permissions: CHAIR });
    await user.click(
      screen.getByRole("button", { name: /Owner of Owen Bradley/ }),
    );
    await user.click(
      (await screen.findAllByRole("option", { name: /Cole Hartman/ }))[0]!,
    );
    expect(state.setOwner).toHaveBeenLastCalledWith(
      { candidateId: "p1", ownerId: "u2", ownerName: "Cole Hartman" },
      expect.anything(),
    );
  });

  it("offers no Claim when the viewer isn't a member the roster names", () => {
    render(
      <ProspectSide
        candidate={prospect()}
        stages={STAGES}
        tags={TAGS}
        access={rushPipelineAccess(MEMBER)}
        staleDays={7}
        today={TODAY}
        viewerId="me"
        members={MEMBERS.filter((member) => member.user_id !== "me")}
        writable
        onMove={onMove}
      />,
    );
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
  });

  it("names a former member who still owns them in the chair's picker", () => {
    renderSide({
      permissions: CHAIR,
      candidate: prospect({ owner_id: "gone", owner_name: "Sam Reyes" }),
    });
    expect(
      screen.getByRole("button", { name: /Owner of Owen Bradley/ }),
    ).toHaveTextContent("Sam Reyes");
  });

  it("offers no Claim and no follow-up editing on a prospect linked to the viewer", () => {
    renderSide({ candidate: prospect({ user_id: "me" }) });
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Follow-up/ })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "What to do" })).toBeNull();
  });

  it("draws no Stage picker without rush:add, and no tag Add without rush:notes", () => {
    renderSide({
      permissions: MEMBER.filter(
        (key) => key !== "rush:add" && key !== "rush:notes",
      ),
    });
    expect(screen.queryByRole("button", { name: /Stage of/ })).toBeNull();
    expect(screen.getByText("Engaged")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add a tag/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Soccer" })).toBeNull();
  });

  it("says a refused claim in plain words under the row", async () => {
    const user = userEvent.setup();
    state.setOwner.mockImplementation(
      (_input: unknown, options: { onError: (error: unknown) => void }) =>
        options.onError({ status: 409 }),
    );
    renderSide();
    await user.click(screen.getByRole("button", { name: "Claim" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("saves the follow-up's note on Enter and clears it with the X", async () => {
    const user = userEvent.setup();
    renderSide({
      candidate: prospect({ follow_up_on: TODAY, follow_up_note: "Dinner" }),
    });
    const note = screen.getByRole("textbox", { name: "What to do" });
    await user.clear(note);
    await user.type(note, "House tour{Enter}");
    expect(state.setFollowUp).toHaveBeenCalledWith(
      expect.objectContaining({
        candidateId: "p1",
        dueOn: TODAY,
        note: "House tour",
      }),
      expect.anything(),
    );
    await user.click(screen.getByRole("button", { name: "Clear follow-up" }));
    expect(state.clearFollowUp).toHaveBeenCalledWith("p1", expect.anything());
  });

  it("rates with a star and votes", async () => {
    const user = userEvent.setup();
    renderSide({ permissions: RESULTS });
    await user.click(screen.getByRole("button", { name: "5 of 5" }));
    expect(state.rate).toHaveBeenCalledWith(
      { candidateId: "p1", rating: 5 },
      expect.anything(),
    );
    await user.click(screen.getByRole("button", { name: "Vote" }));
    expect(state.vote).toHaveBeenCalledWith("p1", expect.anything());
    expect(screen.getByText("★ 4.4 · 12 ratings")).toBeInTheDocument();
    expect(screen.getByText("13")).toBeInTheDocument();
  });

  it("hides everyone's rating and the vote count without view results", () => {
    renderSide({
      permissions: MEMBER,
      candidate: prospect({ viewer_has_voted: true }),
    });
    expect(screen.getByText("Voted")).toBeInTheDocument();
    expect(screen.queryByText("Everyone")).toBeNull();
    expect(screen.queryByText(/4\.4/)).toBeNull();
    expect(screen.queryByText("13")).toBeNull();
  });

  it("adds and removes tags, and a chair creates one", async () => {
    const user = userEvent.setup();
    renderSide({ permissions: CHAIR });
    await user.click(screen.getByRole("button", { name: "Remove Soccer" }));
    expect(state.changeTags).toHaveBeenCalledWith(
      { candidateId: "p1", remove: "t1" },
      expect.anything(),
    );
    await user.click(
      screen.getByRole("button", { name: "Add a tag to Owen Bradley" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Wants to live in" }),
    );
    expect(state.changeTags).toHaveBeenLastCalledWith(
      { candidateId: "p1", add: "t2" },
      expect.anything(),
    );
    await user.click(
      screen.getByRole("button", { name: "Add a tag to Owen Bradley" }),
    );
    await user.type(
      await screen.findByRole("textbox", { name: "Find or create a tag" }),
      "Legacy",
    );
    await user.click(screen.getByRole("button", { name: "Create “Legacy”" }));
    expect(state.createTag).toHaveBeenCalledWith("Legacy", expect.anything());
  });

  it("leaves the bid to the pane's strip", () => {
    renderSide({
      permissions: CHAIR,
      candidate: prospect({
        bid_state: "declined",
        bid_answered_by_name: "Dana",
      }),
    });
    expect(screen.queryByText(/^Declined, recorded by Dana/)).toBeNull();
    expect(screen.queryByText("Bid")).toBeNull();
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
    renderSide({
      candidate: prospect({ origin: "pnm", created_by_name: null }),
    });
    const form = screen.getByRole("heading", { name: "From the sign-up form" })
      .parentElement!.parentElement!;
    expect(within(form).getByText("2029")).toBeInTheDocument();
    expect(within(form).getByText("Finance")).toBeInTheDocument();
    expect(
      within(form).getByRole("link", { name: "owen@example.edu" }),
    ).toHaveAttribute("href", "mailto:owen@example.edu");
  });

  describe("the sign-up form's asks (#5985)", () => {
    const signedUp = (extra: Partial<RushPipelineCandidate> = {}) =>
      prospect({ origin: "pnm", created_by_name: null, ...extra });
    const submission = (extra: Record<string, unknown> = {}) => ({
      submitted_at: new Date().toISOString(),
      email: "owen@example.edu",
      first_name: "Owen",
      last_name: "Bradley",
      preferred_name: null,
      class_year: 2029,
      phone: null,
      source_label: null,
      referrer_text: "Mike from my dorm",
      referrer_suggestion: { user_id: "u9", display_name: "Michael Smith" },
      referrer_confirmed: false,
      namesake: { candidate_id: "p0", display_name: "Owen Bradley" },
      answers: [],
      ...extra,
    });

    it("asks before linking, says what tells the namesake apart, and opens the one that remains", async () => {
      const user = userEvent.setup();
      state.form = submission();
      state.others = [
        prospect({ id: "p0", stage: "met", created_by_name: "Cole Hartman" }),
      ];
      state.link.mockImplementation(
        (_id: string, options: { onLinked: (id: string) => void }) =>
          options.onLinked("p0"),
      );
      renderSide({ candidate: signedUp() });
      expect(
        screen.getByText("Same person as Owen Bradley, added by hand?"),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Added by Cole Hartman · Met"),
      ).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Same person" }));
      expect(state.link).not.toHaveBeenCalled();
      const dialog = await screen.findByRole("dialog");
      expect(
        within(dialog).getByText("Link them as one prospect?"),
      ).toBeInTheDocument();
      expect(within(dialog).getByText(/can't be undone/)).toBeInTheDocument();
      await user.click(within(dialog).getByRole("button", { name: "Link" }));
      expect(state.link).toHaveBeenCalledWith("p1", expect.anything());
      expect(state.replace).toHaveBeenCalledWith({ prospect: "p0" });
    });

    it("greys Same person while the prospect holds a live bid", async () => {
      const user = userEvent.setup();
      state.form = submission();
      renderSide({ candidate: signedUp({ bid_state: "extended" }) });
      await user.click(screen.getByRole("button", { name: "Same person" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(state.link).not.toHaveBeenCalled();
    });

    it("says Not them to the namesake, and confirms or drops the referrer, showing what they typed", async () => {
      const user = userEvent.setup();
      state.form = submission();
      renderSide({ candidate: signedUp() });
      await user.click(
        screen.getByRole("button", {
          name: "Not them: not the same as Owen Bradley",
        }),
      );
      expect(state.notNamesake).toHaveBeenCalledWith("p1", expect.anything());
      expect(screen.getByText("Michael Smith")).toBeInTheDocument();
      expect(screen.getByText("Wrote “Mike from my dorm”")).toBeInTheDocument();
      await user.click(
        screen.getByRole("button", {
          name: "Confirm Michael Smith referred them",
        }),
      );
      expect(state.confirmReferrer).toHaveBeenCalledWith(
        "p1",
        expect.anything(),
      );
      await user.click(
        screen.getByRole("button", {
          name: "Not them: Michael Smith didn't refer them",
        }),
      );
      expect(state.notReferrer).toHaveBeenCalledWith("p1", expect.anything());
    });

    it("marks a confirmed referrer for anyone, and asks nothing without rush:add or under a hold", () => {
      state.form = submission({ referrer_confirmed: true });
      renderSide({
        permissions: ["members:view", "rush:view"],
        candidate: signedUp(),
      });
      expect(screen.getByText("Michael Smith")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Confirmed" }),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Mike from my dorm/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Same person" })).toBeNull();
      cleanup();
      state.form = submission();
      renderSide({ candidate: signedUp(), writable: false });
      expect(screen.queryByRole("button", { name: "Same person" })).toBeNull();
      expect(
        screen.queryByRole("button", { name: /referred them/ }),
      ).toBeNull();
    });

    it("shows a hand-added prospect the form a link gave them", () => {
      state.form = submission({ namesake: null, referrer_confirmed: true });
      renderSide();
      expect(
        screen.getByRole("heading", { name: "From the sign-up form" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "owen@example.edu" }),
      ).toBeInTheDocument();
    });

    it("draws nothing for a hand-added prospect while its form loads or if the read fails", () => {
      for (const read of ["pending", "error"] as const) {
        state.formRead = read;
        renderSide();
        expect(screen.queryByText("From the sign-up form")).toBeNull();
        cleanup();
      }
      state.formRead = "pending";
      renderSide({ candidate: signedUp() });
      expect(screen.getByText("From the sign-up form")).toBeInTheDocument();
    });
  });

  it("takes every write away under a paid-write hold", () => {
    renderSide({
      permissions: CHAIR,
      writable: false,
      candidate: prospect({ follow_up_on: TODAY, follow_up_note: "Dinner" }),
    });
    expect(screen.queryByRole("button", { name: /Stage of/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Owner of/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "What to do" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Clear follow-up" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "5 of 5" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Vote" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Soccer" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Add a tag/ })).toBeNull();
    expect(screen.getByText("You rated 3 of 5")).toBeInTheDocument();
  });
});
