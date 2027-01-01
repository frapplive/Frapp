/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { createFrappClient } from "@repo/api-sdk";
import {
  rushCompareRows,
  rushDuplicatePair,
  useRushCompare,
  useRushDuplicate,
  type RushDuplicatePair,
} from "./rush-duplicate";
import {
  dropAllKeptDrafts,
  hasKeptDraft,
  readKeptDraft,
  writeKeptDraft,
} from "./kept-drafts";
import { rushPipelineAccess } from "./rush-pipeline";
import type { RushSignUpSubmission } from "./rush-prospect-side";
import {
  rushCandidateFixture as candidate,
  rushPipelineFixture,
  rushStageFixture,
} from "./rush-fixtures";
import { FrappClientProvider } from "./use-frapp-client";
import {
  rushPipelineKeys,
  useRushPipeline,
  type RushNote,
  type RushPipeline,
  type RushPipelineCandidate,
} from "./use-rush-pipeline";

/**
 * Two prospects who may be one (#5985): which two, what Compare says each
 * holds and the merged one keeps, who may answer, and what an answer does.
 */

const TODAY = "2026-12-21";
const CHAPTER = "chapter-1";

const STAGES = [
  rushStageFixture("new", "New", "new", 0),
  rushStageFixture("table", "At the table", "new", 1),
  rushStageFixture("met", "Met", "engaged", 2),
  rushStageFixture("bid", "Bid ready", "bid_ready", 3),
];

const FORM = candidate({
  id: "form",
  origin: "pnm",
  stage: "new",
  created_by_name: null,
  created_at: "2026-12-21T18:00:00.000Z",
  possible_duplicate_id: "added",
});
const ADDED = candidate({
  id: "added",
  stage: "met",
  created_by_name: "Cole Hartman",
  created_at: "2026-12-12T18:00:00.000Z",
  possible_duplicate_id: "form",
});
const PAIR: RushDuplicatePair = { form: FORM, added: ADDED };

const SUBMISSION: RushSignUpSubmission = {
  class_year: 2029,
  answers: [{ question: "Looking for", answer: "Friends" }],
  referrer_text: "trevor",
  referrer_suggestion: { user_id: "u-trevor", display_name: "Trevor Nakamura" },
  phone: "518-555-0142",
  email: "owen@example.edu",
};

function note(id: string, body: string, at: string): RushNote {
  return {
    id,
    candidate_id: "added",
    author_id: "u-cole",
    author_name: "Cole Hartman",
    body,
    created_at: at,
    updated_at: at,
  };
}

function rows(
  over: {
    form?: Partial<RushPipelineCandidate>;
    added?: Partial<RushPipelineCandidate>;
    submission?: RushSignUpSubmission | null;
    notes?: { form: RushNote[]; added: RushNote[] };
  } = {},
) {
  const all = rushCompareRows({
    pair: {
      form: { ...FORM, ...over.form },
      added: { ...ADDED, ...over.added },
    },
    stages: STAGES,
    submission: over.submission === undefined ? SUBMISSION : over.submission,
    notes: over.notes ?? { form: [], added: [] },
    today: TODAY,
  });
  return (key: string) => {
    const row = all.find((each) => each.key === key);
    return row && { form: row.form, added: row.added };
  };
}

describe("rushDuplicatePair", () => {
  it("is the same two from either one, the sign-up first", () => {
    expect(rushDuplicatePair(FORM, [FORM, ADDED])).toEqual(PAIR);
    expect(rushDuplicatePair(ADDED, [FORM, ADDED])).toEqual(PAIR);
  });

  it("is nobody without an offer, or once the other one is gone", () => {
    expect(
      rushDuplicatePair({ ...FORM, possible_duplicate_id: null }, [ADDED]),
    ).toBeNull();
    expect(rushDuplicatePair(FORM, [FORM])).toBeNull();
  });
});

describe("rushCompareRows", () => {
  // A date is said without its year only in that year.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T12:00:00`) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists what either one has, in one order, and leaves out what neither has", () => {
    const all = rushCompareRows({
      pair: PAIR,
      stages: STAGES,
      submission: SUBMISSION,
      notes: { form: [], added: [] },
      today: TODAY,
    });
    expect(all.map((row) => row.label)).toEqual([
      "Stage",
      "Class",
      "Phone",
      "Email",
      "Referred by",
      "Notes",
    ]);
    expect(rows()("referrer")).toEqual({
      form: {
        text: "Trevor Nakamura",
        kept: true,
        member: { id: "u-trevor", name: "Trevor Nakamura" },
      },
      added: { text: null, kept: true },
    });
  });

  it("keeps the hand-added stage once it has moved past New", () => {
    expect(rows()("stage")).toEqual({
      form: { text: "New", kept: false },
      added: { text: "Met", kept: true },
    });
  });

  it("takes the sign-up's stage while the hand-added one is in a New stage", () => {
    expect(
      rows({ form: { stage: "bid" }, added: { stage: "table" } })("stage"),
    ).toEqual({
      form: { text: "Bid ready", kept: true },
      added: { text: "At the table", kept: false },
    });
  });

  it("crosses nothing out when both say the same", () => {
    const stage = rows({ form: { stage: "met" } })("stage");
    expect([stage?.form.kept, stage?.added.kept]).toEqual([true, true]);
  });

  it("keeps the hand-added owner and follow-up, else the sign-up's", () => {
    const nate = { owner_id: "u-nate", owner_name: "Nate Sorensen" };
    const cole = { owner_id: "u-cole", owner_name: "Cole Hartman" };
    const both = rows({ form: nate, added: cole })("owner");
    expect([both?.form.kept, both?.added.kept]).toEqual([false, true]);
    expect(rows({ form: nate })("owner")).toEqual({
      form: {
        text: "Nate Sorensen",
        kept: true,
        member: { id: "u-nate", name: "Nate Sorensen" },
      },
      added: { text: null, kept: true },
    });

    const call = { follow_up_on: "2026-12-22", follow_up_note: "Call him" };
    const lunch = { follow_up_on: "2026-12-21", follow_up_note: "Lunch" };
    expect(rows({ form: call, added: lunch })("follow-up")).toEqual({
      form: { text: "Tomorrow · Call him", kept: false },
      added: { text: "Today · Lunch", kept: true },
    });
    expect(rows({ form: call })("follow-up")?.form.kept).toBe(true);
  });

  it("keeps no owner or follow-up for the member the prospect is (#8602)", () => {
    const self = { owner_id: "u-self", owner_name: "Owen Reyes" };
    const cole = { owner_id: "u-cole", owner_name: "Cole Hartman" };
    const linked = { user_id: "u-self" };
    const kept = (over: Parameters<typeof rows>[0], key: string) => {
      const row = rows(over)(key);
      return [row?.form.kept, row?.added.kept];
    };
    expect(kept({ form: self, added: linked }, "owner")).toEqual([false, true]);
    // The hand-added one's own owner, once the sign-up says who it is.
    expect(
      kept({ form: { ...cole, ...linked }, added: self }, "owner"),
    ).toEqual([true, false]);

    const call = {
      follow_up_on: "2026-12-22",
      follow_up_note: "Call him",
      follow_up_user_id: "u-self",
    };
    expect(kept({ form: call, added: linked }, "follow-up")).toEqual([
      false,
      true,
    ]);
    expect(
      kept(
        { form: { ...call, follow_up_user_id: "u-cole" }, added: linked },
        "follow-up",
      ),
    ).toEqual([true, true]);
  });

  it("keeps the later of the two last contacts", () => {
    const contact = (form: string | null, added: string | null) =>
      rows({
        form: { last_contact_on: form },
        added: { last_contact_on: added },
      })("last-contact");
    expect(contact("2026-12-19", "2026-12-18")).toEqual({
      form: { text: "Saturday, December 19", kept: true },
      added: { text: "Friday, December 18", kept: false },
    });
    expect(contact("2026-12-17", "2026-12-18")?.form.kept).toBe(false);
    expect(contact(null, "2026-12-18")?.added.kept).toBe(true);
  });

  it("crosses out a bid on the sign-up, which a merge doesn't carry over", () => {
    expect(rows()("bid")).toBeUndefined();
    expect(rows({ form: { bid_state: "declined" } })("bid")).toEqual({
      form: { text: "Said no", kept: false },
      added: { text: null, kept: true },
    });
    expect(rows({ added: { bid_state: "extended" } })("bid")?.added.kept).toBe(
      true,
    );
  });

  it("keeps the viewer's rating of the hand-added one, else the sign-up's", () => {
    const rating = (form: number | null, added: number | null) =>
      rows({ form: { viewer_rating: form }, added: { viewer_rating: added } })(
        "rating",
      );
    expect(rating(null, null)).toBeUndefined();
    expect(rating(5, 2)).toEqual({
      form: { text: "5 of 5", kept: false },
      added: { text: "2 of 5", kept: true },
    });
    expect(rating(5, null)?.form.kept).toBe(true);
  });

  it("shows each side's newest note, and how many more there are", () => {
    const older = note("n1", "Plays soccer", "2026-12-12T18:00:00.000Z");
    const newer = note("n2", "Knows Trevor", "2026-12-14T18:00:00.000Z");
    expect(
      rows({ notes: { form: [], added: [older, newer] } })("notes"),
    ).toEqual({
      form: { text: "Friends", kept: true },
      added: { text: "Knows Trevor", kept: true, more: 1 },
    });
    // What they wrote on the form comes after what members wrote.
    expect(rows({ notes: { form: [older], added: [] } })("notes")).toEqual({
      form: { text: "Plays soccer", kept: true, more: 1 },
      added: { text: null, kept: true },
    });
  });
});

const RECRUITER = rushPipelineAccess(["members:view", "rush:view", "rush:add"]);
const READER = rushPipelineAccess(["members:view", "rush:view"]);
const NOTE_READER = rushPipelineAccess([
  "members:view",
  "rush:view",
  "rush:add",
  "rush:read_notes",
]);

type Client = { GET: ReturnType<typeof vi.fn>; [verb: string]: unknown };

function setup(over: Partial<Client> = {}, pair = PAIR) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData<RushPipeline>(rushPipelineKeys.pipeline(CHAPTER), {
    ...rushPipelineFixture({ stages: STAGES }),
    candidates: [pair.form, pair.added],
  });
  const pipeline = rushPipelineFixture({
    stages: STAGES,
    candidates: [pair.form, pair.added],
  });
  const GET = vi.fn(async (path: string) =>
    path.endsWith("/form")
      ? { data: { submission: SUBMISSION }, error: undefined }
      : path.endsWith("/notes")
        ? { data: [], error: undefined }
        : { data: pipeline, error: undefined },
  );
  const client = { GET, ...over };
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <FrappClientProvider
      client={client as unknown as ReturnType<typeof createFrappClient>}
      chapterId={CHAPTER}
    >
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </FrappClientProvider>
  );
  Wrapper.displayName = "DuplicateWrapper";
  return { wrapper: Wrapper, queryClient, GET };
}

describe("useRushDuplicate", () => {
  const strip = (
    over: Partial<Parameters<typeof useRushDuplicate>[0]> = {},
    pair = PAIR,
  ) =>
    renderHook(
      () =>
        useRushDuplicate({
          candidate: pair.form,
          access: RECRUITER,
          today: TODAY,
          viewerId: "me",
          hold: null,
          ...over,
        }),
      { wrapper: setup({}, pair).wrapper },
    ).result;

  it("says who added the other one, or when they signed up", () => {
    expect(strip().current).toMatchObject({
      lead: "Possible duplicate",
      note: "Added by Cole Hartman",
      canCompare: true,
    });
    expect(strip({ candidate: ADDED }).current?.note).toBe("Signed up today");
  });

  it("tells a reader, who can't answer it", () => {
    const current = strip({ access: READER }).current;
    expect(current?.lead).toBe("Possible duplicate");
    expect(current?.canCompare).toBe(false);
  });

  it("offers no Compare under a hold, or to the prospect themself", () => {
    expect(strip({ hold: "Billing is past due" }).current?.canCompare).toBe(
      false,
    );
    const mine = { form: { ...FORM, user_id: "me" }, added: ADDED };
    expect(strip({ candidate: mine.added }, mine).current?.canCompare).toBe(
      false,
    );
  });

  it("offers no Compare until it's known who is looking", () => {
    expect(strip({ viewerId: null }).current?.canCompare).toBe(false);
  });

  it("draws nothing for a prospect nobody else may be", () => {
    expect(
      strip({ candidate: { ...FORM, possible_duplicate_id: null } }).current,
    ).toBeNull();
  });
});

describe("useRushCompare", () => {
  function compare(
    client: Partial<Client> = {},
    { openId = "form", pair = PAIR, access = RECRUITER } = {},
  ) {
    const env = setup(client, pair);
    const onClose = vi.fn();
    const onOpen = vi.fn();
    const said = vi.fn();
    const { result } = renderHook(
      () =>
        useRushCompare({
          pair,
          openId,
          stages: STAGES,
          access,
          viewerId: "me",
          today: TODAY,
          onClose,
          onOpen,
          failed: (title) => () => said(title),
        }),
      { wrapper: env.wrapper },
    );
    return { ...env, result, onClose, onOpen, said };
  }
  const linked = () =>
    vi.fn().mockResolvedValue({ data: { candidate_id: "added" } });

  it("waits for the form, and never asks for notes the role can't read", async () => {
    const { result, GET } = compare();
    expect(result.current.rows).toBeNull();
    await waitFor(() => expect(result.current.rows).not.toBeNull());
    expect(result.current.heads).toEqual({
      form: "Signed up today",
      added: "Added December 12",
    });
    expect(GET.mock.calls.map(([path]) => path)).not.toContain(
      "/v1/rush/candidates/{id}/notes",
    );
  });

  it("reads each side's own notes for a role that may", async () => {
    const GET = vi.fn(
      async (path: string, init: { params: { path: { id: string } } }) =>
        path.endsWith("/form")
          ? { data: { submission: SUBMISSION } }
          : {
              data: [
                note(
                  "n",
                  `About ${init.params.path.id}`,
                  "2026-12-12T18:00:00Z",
                ),
              ],
            },
    );
    const { result } = compare({ GET }, { access: NOTE_READER });
    await waitFor(() => expect(result.current.rows).not.toBeNull());
    expect(
      result.current.rows?.find((row) => row.key === "notes"),
    ).toMatchObject({
      form: { text: "About form" },
      added: { text: "About added" },
    });
  });

  it("says a failed read and tries it again, never comparing on half of it", async () => {
    const GET = vi
      .fn()
      .mockResolvedValueOnce({ error: { statusCode: 500 } })
      .mockResolvedValue({ data: { submission: SUBMISSION } });
    const { result } = compare({ GET });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.rows).toBeNull();
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.rows).not.toBeNull());
    expect(result.current.error).toBeNull();
  });

  it("carries what was half-written about the sign-up to the one that remains", async () => {
    const key = (form: string) => `anon\u0000${CHAPTER}\u0000draft:${form}`;
    writeKeptDraft(key("rush-note:form"), "Met his brother");
    writeKeptDraft(key("rush-note:added"), "Call him");
    writeKeptDraft(key("rush-contact:form"), { note: "Quad" });
    const { result, onOpen } = compare({ POST: linked() });
    act(() => result.current.merge.run());
    await waitFor(() => expect(onOpen).toHaveBeenCalled());
    expect(readKeptDraft(key("rush-note:added"))).toBe(
      "Call him\n\nMet his brother",
    );
    expect(readKeptDraft(key("rush-contact:added"))).toEqual({ note: "Quad" });
    expect(hasKeptDraft(key("rush-note:form"))).toBe(false);
    dropAllKeptDrafts();
  });

  it("merges the sign-up, and opens the one that remains, with nothing left to ask", async () => {
    const POST = linked();
    const { result, onClose, onOpen, queryClient } = compare({ POST });
    act(() => result.current.merge.run());
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith("added"));
    expect(onClose).toHaveBeenCalled();
    expect(POST.mock.calls[0]?.[1]).toEqual({
      params: { path: { id: "form" } },
    });
    // The remaining one opens before the list is read again.
    const pipeline = queryClient.getQueryData<RushPipeline>(
      rushPipelineKeys.pipeline(CHAPTER),
    );
    expect(
      pipeline?.candidates.find((c) => c.id === "added")?.possible_duplicate_id,
    ).toBeNull();
  });

  it("merges the sign-up from the hand-added one's page too, which stays open", async () => {
    const POST = linked();
    const { result, onClose, onOpen } = compare({ POST }, { openId: "added" });
    act(() => result.current.merge.run());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(POST.mock.calls[0]?.[1]).toEqual({
      params: { path: { id: "form" } },
    });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it.each([
    ["extended", "Undo the bid first"],
    ["accepted", "Undo that they joined first"],
    ["declined", null],
  ] as const)("with the sign-up's bid %s, Merge waits on: %s", (bid, unmet) => {
    const { result } = compare(
      {},
      { pair: { form: { ...FORM, bid_state: bid }, added: ADDED } },
    );
    expect(result.current.merge.unmet).toBe(unmet);
  });

  it("closes and says a refused merge", async () => {
    const POST = vi.fn().mockResolvedValue({ error: { statusCode: 409 } });
    const { result, onClose, onOpen, said } = compare({ POST });
    act(() => result.current.merge.run());
    await waitFor(() =>
      expect(said).toHaveBeenCalledWith("Couldn't merge them"),
    );
    expect(onClose).toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it.each([
    ["Merge", "merge", "Couldn't merge them"],
    [
      "Different people",
      "different",
      "Couldn't save that they're different people",
    ],
  ] as const)(
    "says a refused %s even when the question goes with the reload",
    async (_answer, which, title) => {
      const refusal = vi.fn().mockResolvedValue({ error: { statusCode: 409 } });
      const { wrapper, queryClient } = setup({
        POST: refusal,
        DELETE: refusal,
        // The list lands at once without the pair, the form never does.
        GET: vi.fn((path: string) =>
          path.endsWith("/form")
            ? new Promise(() => undefined)
            : Promise.resolve({
                data: {
                  ...rushPipelineFixture({ stages: STAGES }),
                  candidates: [FORM, ADDED].map((each) => ({
                    ...each,
                    possible_duplicate_id: null,
                  })),
                },
              }),
        ),
      });
      const said = vi.fn();
      // As the apps mount it: Compare is there while the pair is.
      const answer: { run?: () => void } = {};
      function Ask() {
        const compare = useRushCompare({
          pair: PAIR,
          openId: "form",
          stages: STAGES,
          access: RECRUITER,
          viewerId: "me",
          today: TODAY,
          onClose: vi.fn(),
          onOpen: vi.fn(),
          failed: (words) => () => said(words),
        });
        answer.run = compare[which].run;
        return null;
      }
      function Page() {
        const { data } = useRushPipeline();
        const all = data?.candidates ?? [];
        const open = all.find((each) => each.id === FORM.id);
        const pair = open ? rushDuplicatePair(open, all) : null;
        return pair ? <Ask /> : <p>gone</p>;
      }
      const screen = render(<Page />, { wrapper });
      act(() => answer.run?.());
      await waitFor(() => expect(screen.getByText("gone")).toBeTruthy());
      expect(said).toHaveBeenCalledWith(title);
      queryClient.clear();
    },
  );

  it("Different people drops the question, and holds Merge while it is saved", async () => {
    let land: (value: unknown) => void = () => undefined;
    const DELETE = vi.fn(() => new Promise((resolve) => (land = resolve)));
    const POST = linked();
    const { result, onClose } = compare({ DELETE, POST });
    act(() => result.current.different.run());
    await waitFor(() => expect(result.current.different.pending).toBe(true));
    act(() => result.current.merge.run());
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => land({ data: undefined }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(DELETE).toHaveBeenCalledWith(
      "/v1/rush/candidates/{id}/form/namesake",
      { params: { path: { id: "form" } } },
    );
    expect(POST).not.toHaveBeenCalled();
  });
});
