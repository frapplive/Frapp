import { useRouter } from "expo-router";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RushPipelineCandidate } from "@repo/hooks";
import type { RushPipelineAccess } from "@repo/hooks/rush-pipeline";

/**
 * One prospect on the phone (#7501, 3G8; R14Prospect, R15Recruit), web's
 * `prospect-pane.spec.tsx` and `prospect-side.spec.tsx` as a screen: the
 * header's one main move, the quick-log chips and the Log a contact sheet,
 * the note composer and its gate, Close and Reopen, the paid-write hold,
 * the Details sheet's gates, and the recheck before "gone". The bid's
 * states are `bid-strip.spec.tsx`'s. The reads are stand-ins; the rules are
 * `@repo/hooks`' own.
 */
const { state, mutation } = vi.hoisted(() => {
  const state = {
    entry: {} as Record<string, unknown>,
    pipeline: {} as Record<string, unknown>,
    hold: null as string | null,
    contacts: [] as unknown[],
    notes: [] as unknown[],
    form: null as unknown,
    formRead: "done" as "done" | "pending" | "error",
    calls: {} as Record<string, ReturnType<typeof vi.fn>>,
  };
  /** A write's stand-in, its calls kept under its name. */
  const mutation = (name: string) => () => {
    state.calls[name] ??= vi.fn();
    state.calls[`${name}Async`] ??= vi.fn(() => Promise.resolve({}));
    return {
      mutate: state.calls[name],
      mutateAsync: state.calls[`${name}Async`],
      change: state.calls[name],
      isPending: false,
    };
  };
  return { state, mutation };
});

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    FlatList: RenderingFlatList,
    Linking: { openURL: vi.fn(() => Promise.resolve()) },
  };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
}));
// Subpath imports escape a barrel mock: each read is mocked at its own path.
vi.mock("@repo/hooks/rush-entry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/rush-entry")>()),
  useRushEntry: () => state.entry,
}));
vi.mock("@repo/hooks/use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush-pipeline")>()),
  useRushPipeline: () => state.pipeline,
  useRushContacts: () => ({
    data: state.contacts,
    isPending: false,
    isError: false,
  }),
  useRushNotes: () => ({ data: state.notes, isPending: false, isError: false }),
  useMoveRushStage: mutation("move"),
  useLogRushContact: mutation("log"),
  useAddRushNote: mutation("addNote"),
  useEditRushNote: mutation("editNote"),
  useDeleteRushNote: mutation("deleteNote"),
  useClearRushFollowUp: mutation("clearFollowUp"),
  useSetRushFollowUp: mutation("setFollowUp"),
  useSetRushOwner: mutation("setOwner"),
  useRateRushCandidate: mutation("rate"),
  useSetRushCandidateTags: mutation("tags"),
  useCreateRushTag: mutation("createTag"),
  useRecordRushDecline: mutation("decline"),
  useRecordRushAcceptance: mutation("accept"),
  useConfirmRushAcceptance: mutation("confirm"),
  useRescindRushBid: mutation("rescind"),
}));
vi.mock("@repo/hooks/use-rush", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush")>()),
  useVoteRushCandidate: mutation("vote"),
  useBidRushCandidate: mutation("extend"),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useChapterRoster: () => ({
    data: [{ user_id: "me", display_name: "Cole Hartman" }],
  }),
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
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
  useLinkFormNamesake: (options: { onLinked: (id: string) => void }) => {
    const write = mutation("link")();
    return {
      ...write,
      mutate: (id: string) =>
        (write.mutate as (...args: unknown[]) => void)(id, options),
    };
  },
  useDismissFormNamesake: mutation("notNamesake"),
  useConfirmFormReferrer: mutation("confirmReferrer"),
  useDismissFormReferrer: mutation("notReferrer"),
}));

import {
  RUSH_BID_STRIP_WORDS as STRIP,
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
} from "@repo/hooks";
import {
  rushCandidateFixture,
  rushPipelineFixture,
  rushStageFixture,
} from "@repo/hooks/rush-fixtures";
import { rushPipelineAccess } from "@repo/hooks/rush-pipeline";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import { RUSH_CONTACT_KIND_PAST } from "@repo/validation";
import {
  PROSPECT_PHONE_WORDS,
  ProspectScreen,
} from "@/frapp/recruitment/prospect-screen";
import { prospectPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

/** Today on this phone, in whatever time zone the run is in. */
const TODAY = "2026-12-10";

const stage = rushStageFixture;

const STAGES = [
  stage("new", "New", "new", 0),
  stage("met", "Met", "met", 0),
  stage("bid_ready", "Bid ready", "bid_ready", 0),
  stage("passed", "Passed", "closed", 0),
  stage("withdrew", "Withdrew", "closed", 1),
];

const candidate = (extra: Partial<RushPipelineCandidate> = {}) =>
  rushCandidateFixture({
    // Midday in UTC, so the day is the same in Tokyo.
    created_at: `${TODAY}T03:00:00.000Z`,
    ...extra,
  });

const MEMBER = ["members:view", "rush:view", "rush:add"];

function entry(permissions: string[]) {
  return {
    term: "Recruitment",
    access: rushPipelineAccess(permissions) as RushPipelineAccess,
    show: true,
    settled: true,
  };
}

function pipeline(
  candidates: RushPipelineCandidate[] = [candidate()],
  extra: Record<string, unknown> = {},
) {
  return {
    data: rushPipelineFixture({ stages: STAGES, candidates }),
    isError: false,
    error: null,
    isFetching: false,
    fetchStatus: "idle",
    refetch: vi.fn(() => Promise.resolve()),
    ...extra,
  };
}

let tree: ReactTestRenderer | undefined;
const draw = async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <ProspectScreen candidateId="p1" />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
const { find, press } = pressByLabel(() => tree!);
const labels = () =>
  find(/./).map((node) => node.props.accessibilityLabel as string);
const type = async (label: string, value: string) => {
  const [node] = find(label, "onChangeText");
  if (!node) throw new Error(`No field named ${label}`);
  await act(async () => node.props.onChangeText(value));
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  // Local noon, so "today" is the same day in every time zone.
  vi.setSystemTime(new Date(2026, 11, 10, 12));
  state.calls = {};
  state.hold = null;
  state.contacts = [];
  state.notes = [];
  state.form = null;
  state.formRead = "done";
  state.entry = entry(MEMBER);
  state.pipeline = pipeline();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

describe("a prospect on the phone", () => {
  it("names them with their stage, and moves them to the next stage", async () => {
    await draw();
    expect(text()).toContain("Owen Bradley");
    expect(text()).toContain("New ·");
    expect(labels()).toContain(PROSPECT_PHONE_WORDS.details);
    await press(WORDS.moveTo("Met"));
    expect(state.calls.move).toHaveBeenCalledWith(
      { candidateId: "p1", stage: "met", closedReason: undefined },
      expect.anything(),
    );
  });

  it("logs Texted, Called and Met in person today with one press", async () => {
    await draw();
    await press(RUSH_CONTACT_KIND_PAST.call);
    expect(state.calls.log).toHaveBeenCalledWith(
      {
        candidateId: "p1",
        kind: "call",
        contactedOn: TODAY,
        byName: "Cole Hartman",
      },
      expect.anything(),
    );
    expect(labels()).toEqual(
      expect.arrayContaining([
        RUSH_CONTACT_KIND_PAST.text,
        RUSH_CONTACT_KIND_PAST.in_person,
      ]),
    );
  });

  it("opens the Log a contact sheet from More ways: another kind, or another day with a note", async () => {
    await draw();
    await press(WORDS.moreKinds);
    expect(text()).toContain(WORDS.logTitle("Owen Bradley"));
    await press(RUSH_CONTACT_KIND_PAST.email);
    expect(state.calls.log).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "email", contactedOn: TODAY }),
      expect.anything(),
    );
    expect(text()).not.toContain(WORDS.logTitle("Owen Bradley"));

    await press(WORDS.moreKinds);
    await type(WORDS.note, "Talked about the house");
    await press(WORDS.logCommit);
    expect(state.calls.logAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "text",
        contactedOn: TODAY,
        note: "Talked about the house",
      }),
    );
  });

  it("writes a note to a role with rush:notes, and hides the composer from one without", async () => {
    await draw();
    expect(find(WORDS.noteLabel("Owen Bradley"), "onChangeText")).toHaveLength(
      0,
    );

    state.entry = entry([...MEMBER, "rush:notes", "rush:read_notes"]);
    act(() => tree?.unmount());
    await draw();
    const [field] = find(WORDS.noteLabel("Owen Bradley"), "onChangeText");
    expect(field!.props.placeholder).toBe("Write a note about Owen");
    await type(WORDS.noteLabel("Owen Bradley"), "Great at the cookout");
    await press(WORDS.addNote);
    expect(state.calls.addNoteAsync).toHaveBeenCalledWith({
      candidateId: "p1",
      body: "Great at the cookout",
    });
  });

  it("says a role that writes notes but can't read them can't see the others", async () => {
    state.entry = entry([...MEMBER, "rush:notes"]);
    await draw();
    expect(text()).toContain(WORDS.notesHidden);
  });

  it("shows a due follow-up with Done", async () => {
    state.pipeline = pipeline([
      candidate({ follow_up_on: TODAY, follow_up_note: "Ask about Friday" }),
    ]);
    await draw();
    expect(text()).toContain("Ask about Friday");
    await press(WORDS.done);
    expect(state.calls.clearFollowUp).toHaveBeenCalledWith(
      "p1",
      expect.anything(),
    );
  });

  it("holds every write while paid writes are held, and says why", async () => {
    state.hold = "Billing needs attention";
    state.entry = entry([...MEMBER, "rush:notes", "rush:read_notes"]);
    await draw();
    expect(text()).toContain("Billing needs attention");
    expect(labels()).not.toContain(RUSH_CONTACT_KIND_PAST.text);
    expect(find(WORDS.noteLabel("Owen Bradley"), "onChangeText")).toHaveLength(
      0,
    );
    await press(WORDS.moveTo("Met"));
    expect(state.calls.move).not.toHaveBeenCalled();
    expect(labels()).not.toContain("More for Owen Bradley");
  });

  it("closes from the ..., asking which closed stage and why", async () => {
    await draw();
    await press("More for Owen Bradley");
    await press(STRIP.close);
    expect(text()).toContain(RUSH_MOVE_WORDS.pickStage);
    expect(state.calls.move).not.toHaveBeenCalled();
  });

  it("shows a closed prospect's reason and reopens them in the first working stage", async () => {
    state.pipeline = pipeline([
      candidate({ stage: "passed", closed_reason: "not_interested" }),
    ]);
    await draw();
    expect(
      tree!.root.findAll((n) => n.props.testID === "bid-strip").length,
    ).toBe(1);
    // Notes still work; no logged contact (R15Recruit).
    expect(labels()).not.toContain(RUSH_CONTACT_KIND_PAST.call);
    expect(labels()).not.toContain(WORDS.moreKinds);
    await press(STRIP.reopen);
    expect(state.calls.move).toHaveBeenCalledWith(
      { candidateId: "p1", stage: "new", closedReason: undefined },
      expect.anything(),
    );
  });

  it("draws an accepted bid's lines and offers no Log a contact (R15Recruit)", async () => {
    state.pipeline = pipeline([
      candidate({
        bid_state: "accepted",
        bid_extended_at: new Date(2026, 11, 8, 20).toISOString(),
        bid_extended_by_name: "Dana Reyes",
        bid_answered_at: new Date(2026, 11, 10, 9).toISOString(),
        bid_answered_via: "pnm",
        bid_invite_sent: true,
      }),
    ]);
    await draw();
    expect(text()).toContain("Accepted today");
    expect(text()).toContain("extended a bid");
    expect(text()).toContain("confirmed from the email");
    expect(text()).toContain("was invited to join");
    expect(labels()).not.toContain(RUSH_CONTACT_KIND_PAST.call);
    expect(labels()).not.toContain(WORDS.moreKinds);
  });

  it("reads the pipeline again once before saying the prospect is gone", async () => {
    const refetch = vi.fn(() => Promise.resolve());
    state.pipeline = pipeline([], { refetch });
    await draw();
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(text()).toContain(RUSH_BOARD_WORDS.gone);
  });

  it("waits while the read is in flight, and never calls a prospect gone then", async () => {
    state.pipeline = pipeline([], {
      isFetching: true,
      fetchStatus: "fetching",
    });
    await draw();
    expect(text()).not.toContain(RUSH_BOARD_WORDS.gone);
  });

  it("says why a role without rush:view can't open it", async () => {
    state.entry = { ...entry(["members:view"]), show: false };
    await draw();
    expect(text()).toContain(RUSH_BOARD_WORDS.cantSee("Recruitment"));
  });
});

describe("the Details sheet", () => {
  it("reads the stage and owner as words to a role that can't change them", async () => {
    state.entry = entry(["members:view", "rush:view"]);
    await draw();
    await press(PROSPECT_PHONE_WORDS.details);
    const shown = text();
    expect(shown).toContain(WORDS.stage);
    expect(shown).toContain(WORDS.noOwner);
    expect(
      labels().some((l) => l.startsWith(WORDS.stageOf("Owen Bradley"))),
    ).toBe(false);
    expect(labels()).not.toContain(WORDS.claim);
    expect(shown).not.toContain(WORDS.thinks);
    expect(shown).not.toContain(WORDS.tags);
  });

  it("lets rush:add pick the stage and claim an unowned prospect", async () => {
    await draw();
    await press(PROSPECT_PHONE_WORDS.details);
    expect(
      labels().some((l) => l.startsWith(WORDS.stageOf("Owen Bradley"))),
    ).toBe(true);
    await press(WORDS.claim);
    expect(state.calls.setOwner).toHaveBeenCalledWith(
      { candidateId: "p1", ownerId: "me", ownerName: "Cole Hartman" },
      expect.anything(),
    );
  });

  it("rates and votes for rush:vote, and shows results only to rush:view_results", async () => {
    state.entry = entry([...MEMBER, "rush:vote"]);
    await draw();
    await press(PROSPECT_PHONE_WORDS.details);
    expect(text()).toContain(WORDS.yourRating);
    expect(text()).not.toContain(WORDS.everyone);
    await press(WORDS.rateStep(4, 5));
    expect(state.calls.rate).toHaveBeenCalledWith(
      { candidateId: "p1", rating: 4 },
      expect.anything(),
    );
    await press(WORDS.vote);
    expect(state.calls.vote).toHaveBeenCalledWith("p1", expect.anything());
  });

  it("shows tags with Add to a role that writes notes", async () => {
    state.entry = entry([...MEMBER, "rush:notes"]);
    state.pipeline = {
      ...pipeline([candidate({ tag_ids: ["t1"] })]),
      data: {
        stages: STAGES,
        tags: [
          { id: "t1", label: "Legacy" },
          { id: "t2", label: "Athlete" },
        ],
        candidates: [candidate({ tag_ids: ["t1"] })],
        stale_days: 7,
      },
    };
    await draw();
    await press(PROSPECT_PHONE_WORDS.details);
    expect(text()).toContain("Legacy");
    expect(labels()).toContain("Remove Legacy");
    expect(labels()).toContain(`${WORDS.addTag} a tag to Owen Bradley`);
  });

  describe("the sign-up form's asks (#5985)", () => {
    const signedUp = (extra: Partial<RushPipelineCandidate> = {}) =>
      candidate({
        origin: "pnm",
        created_by: null,
        created_by_name: null,
        ...extra,
      });
    const handAdded = candidate({
      id: "p0",
      stage: "met",
      created_by_name: "Cole Hartman",
    });
    const submission = (extra: Record<string, unknown> = {}) => ({
      submitted_at: `${TODAY}T03:00:00.000Z`,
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
      state.pipeline = pipeline([signedUp(), handAdded]);
      state.form = submission();
      state.calls.link = vi.fn(
        (_id: string, options: { onLinked: (id: string) => void }) =>
          options.onLinked("p0"),
      );
      await draw();
      await press(PROSPECT_PHONE_WORDS.details);
      expect(text()).toContain(WORDS.sameAs("Owen Bradley"));
      expect(text()).toContain("Added by Cole Hartman · Met");
      await press(WORDS.samePerson);
      expect(state.calls.link).not.toHaveBeenCalled();
      expect(text()).toContain(WORDS.linkQuestion);
      expect(text()).toContain(WORDS.linkLine("Owen Bradley"));
      await press(WORDS.link);
      expect(state.calls.link).toHaveBeenCalledWith("p1", expect.anything());
      expect(vi.mocked(useRouter)().replace).toHaveBeenCalledWith(
        prospectPath("p0"),
      );
    });

    it("greys Same person while the prospect holds a live bid", async () => {
      state.pipeline = pipeline([signedUp({ bid_state: "accepted" })]);
      state.form = submission();
      await draw();
      await press(PROSPECT_PHONE_WORDS.details);
      await press(WORDS.samePerson);
      expect(text()).not.toContain(WORDS.linkQuestion);
      expect(state.calls.link).not.toHaveBeenCalled();
    });

    it("says Not them to the namesake, and confirms or drops the referrer, showing what they typed", async () => {
      state.pipeline = pipeline([signedUp()]);
      state.form = submission();
      await draw();
      await press(PROSPECT_PHONE_WORDS.details);
      await press(WORDS.notNamesake("Owen Bradley"));
      expect(state.calls.notNamesake).toHaveBeenCalledWith(
        "p1",
        expect.anything(),
      );
      expect(text()).toContain("Michael Smith");
      expect(text()).toContain(WORDS.typedReferrer("Mike from my dorm"));
      await press(WORDS.confirmReferrer("Michael Smith"));
      expect(state.calls.confirmReferrer).toHaveBeenCalledWith(
        "p1",
        expect.anything(),
      );
      await press(WORDS.notReferrer("Michael Smith"));
      expect(state.calls.notReferrer).toHaveBeenCalledWith(
        "p1",
        expect.anything(),
      );
    });

    it("marks a confirmed referrer for a role without rush:add, and asks it nothing", async () => {
      state.entry = entry(["members:view", "rush:view"]);
      state.pipeline = pipeline([signedUp()]);
      state.form = submission({ referrer_confirmed: true });
      await draw();
      await press(PROSPECT_PHONE_WORDS.details);
      expect(text()).toContain("Michael Smith");
      expect(labels()).toContain(WORDS.referrerConfirmed);
      expect(text()).not.toContain(WORDS.sameAs("Owen Bradley"));
      expect(labels()).not.toContain(WORDS.confirmReferrer("Michael Smith"));
    });

    it("asks nothing under a paid-write hold, and still shows the form", async () => {
      state.hold = "lapsed";
      state.pipeline = pipeline([signedUp()]);
      state.form = submission();
      await draw();
      await press(PROSPECT_PHONE_WORDS.details);
      expect(text()).toContain(WORDS.fromForm);
      expect(text()).toContain("Michael Smith");
      expect(text()).not.toContain(WORDS.sameAs("Owen Bradley"));
      expect(labels()).not.toContain(WORDS.samePerson);
      expect(labels()).not.toContain(WORDS.confirmReferrer("Michael Smith"));
    });

    it("shows a hand-added prospect the form a link gave them", async () => {
      state.form = submission({ namesake: null, referrer_confirmed: true });
      await draw();
      await press(PROSPECT_PHONE_WORDS.details);
      expect(text()).toContain(WORDS.fromForm);
      expect(text()).toContain("owen@example.edu");
    });

    it("draws nothing for a hand-added prospect while its form loads or if the read fails", async () => {
      for (const read of ["pending", "error"] as const) {
        state.formRead = read;
        await draw();
        await press(PROSPECT_PHONE_WORDS.details);
        expect(text()).not.toContain(WORDS.fromForm);
        expect(text()).not.toContain(WORDS.cantLoadForm);
        act(() => tree?.unmount());
      }
    });
  });
});
