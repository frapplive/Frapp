import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CouncilChapterOfficers } from "@repo/hooks/council-officers";
import type { CouncilJob } from "@repo/validation";

/**
 * A council's Chapters on the phone (#8307), web's `chapters-page.spec.tsx`
 * on the same hooks: requests, members and invites for an officer, members
 * alone for a delegate; Accept in one press, everything that takes
 * something away asked first; Invite a chapter's sheet; and each chapter's
 * own mark (#6071). The reads are stand-ins; the rules are real.
 */
const h = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  kind: "council" as "chapter" | "council",
  rows: undefined as unknown,
  error: null as unknown,
  candidates: [] as unknown[],
  candidatesEnabled: [] as (boolean | undefined)[],
  chaptersEnabled: [] as (boolean | undefined)[],
  council: {
    verified: false,
    review: { status: "waiting", decided_at: null, notify_email: null },
    council_type: "ifc",
    name: "RPI IFC",
  } as Record<string, unknown> | undefined,
  toast: vi.fn(),
  errorToast: vi.fn(),
  answer: vi.fn(),
  inviteSheet: vi.fn(),
  decide: vi.fn<(input: unknown) => Promise<unknown>>(),
  invite: vi.fn<(id: string) => Promise<unknown>>(),
  /** What the council invited by email (#9071), and who it can. */
  invites: vi.fn<() => unknown>(),
  directory: [] as unknown[],
  post: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@repo/hooks/use-council-review", async (original) => ({
  ...(await original<typeof import("@repo/hooks/use-council-review")>()),
  useAnswerCouncilReview: () => ({ mutate: h.answer, isPending: false }),
}));
vi.mock("@/frapp/ui/toast", () => ({
  toast: h.toast,
  errorToast: h.errorToast,
  tellAs: (track: string) => (line: string, outcome?: "failed") =>
    (outcome === "failed" ? h.errorToast : h.toast)({ line, track }),
  dismissToast: vi.fn(),
}));
// The Directory's invite has its own spec; here it says whether it's open.
vi.mock("@/frapp/directory/invite-sheet", () => ({
  InviteSheet: (props: { open: boolean; chapterName: string | null }) => {
    h.inviteSheet(props);
    return null;
  },
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

const query = (data: unknown, error: unknown = null) => ({
  data,
  isPending: data === undefined && !error,
  isError: !!error,
  isFetching: false,
  error,
  refetch: vi.fn(),
});

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useCurrentChapter: () => ({
    data: {
      id: "council-1",
      name: "RPI IFC",
      kind: h.kind,
      council_type: "ifc",
      university: "Rensselaer Polytechnic Institute",
    },
  }),
  useMyPermissions: () => ({ data: { permissions: h.permissions } }),
  useCouncil: () => ({ data: h.council }),
}));
/** Who the council can write to (#8921): the read is a stand-in. */
const officers = vi.hoisted(() => ({
  chapters: [] as CouncilChapterOfficers[],
  enabled: [] as boolean[],
}));
vi.mock("@repo/hooks/use-council-officers", async (importOriginal) => {
  const { officersOfJob } = await import("@repo/hooks/council-officers");
  const { useState } = await import("react");
  return {
    ...(await importOriginal<object>()),
    useCouncilOfficerList: ({ enabled }: { enabled: boolean }) => {
      officers.enabled.push(enabled);
      const [job, setJob] = useState<CouncilJob>("Exec board");
      const { people, gaps, emails } = officersOfJob(officers.chapters, job);
      return {
        query: { data: officers.chapters, isPending: false, isError: false },
        job,
        setJob,
        people,
        gaps,
        emails: { ...emails, coming: false },
        empty: officers.chapters.length === 0,
      };
    },
  };
});

// The reads and writes are mocked where they live, so the shared steps
// (`useCouncilChapterSteps`) and the barrel both get them.
vi.mock("@repo/hooks/use-council-chapters", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/use-council-chapters")
  >()),
  useCouncilChapters: (options?: { enabled?: boolean }) => {
    h.chaptersEnabled.push(options?.enabled);
    return options?.enabled === false
      ? query(undefined)
      : query(h.rows, h.error);
  },
  useCouncilInviteCandidates: (options?: { enabled?: boolean }) => {
    h.candidatesEnabled.push(options?.enabled);
    return query(options?.enabled ? h.candidates : undefined);
  },
  useDecideCouncilChapter: () => ({ mutateAsync: h.decide, isPending: false }),
  useInviteChapter: () => ({ mutateAsync: h.invite, isPending: false }),
}));

import { FrappClientProvider } from "@repo/hooks";
import {
  COUNCIL_CHAPTERS_COPY as COPY,
  COUNCIL_NOTICE_WORDS,
  COUNCIL_HOME_COPY,
  EMPTY_PLACES,
} from "@repo/validation";
import { ChaptersScreen } from "@/frapp/council/chapters-screen";
import { color } from "@repo/theme/phone";
import { tellOpenedAgain } from "@/frapp/ui/opened-again";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { viewWord } from "@/test/view-word";

const listing = {
  org_archetype: "ifc",
  university: "Rensselaer Polytechnic Institute",
  mark_text: null as string | null,
};

function row(
  id: string,
  name: string,
  status: string,
  side: "chapter" | "council" = "council",
  mark: Partial<typeof listing> = {},
) {
  return {
    chapter: { id: `chapter-${id}`, name, ...listing, ...mark },
    link: {
      id: `link-${id}`,
      status,
      proposed_by_side: side,
      asked_by: {
        name: "Morgan Ellis",
        title: "President",
        school_email: "morgan@northfield.edu",
      },
      created_at: "2026-12-23T12:00:00",
    },
  };
}

const ROWS = [
  row("1", "Sigma Tau", "proposed", "chapter"),
  row("2", "Northfield", "accepted"),
  row("3", "Theta Xi", "suspended"),
  row("4", "Omega Pi", "proposed", "council"),
];

const president = (
  id: string,
  name: string,
  state: CouncilChapterOfficers["jobs"][number]["state"],
  people: CouncilChapterOfficers["jobs"][number]["people"] = [],
): CouncilChapterOfficers => ({
  chapter: { id, name, mark_text: null },
  jobs: [{ job: "President", state, people }],
});
const OFFICERS = [
  president("c1", "Northfield", "matched", [
    {
      user_id: "u1",
      name: "Jordan Ellis",
      title: "Archon",
      email: "jordan@example.com",
      email_state: "shared",
    },
  ]),
  president("c2", "Omega Pi", "own", [
    {
      user_id: "u2",
      name: "Maya Kim",
      title: "President",
      email: null,
      email_state: "off",
    },
  ]),
  president("c3", "Theta Xi", "open"),
];

let tree: ReactTestRenderer | undefined;
/** The invites sent by email run on the real hooks, over a stand-in client. */
const client = {
  GET: async (path: string) =>
    path.endsWith("/candidates") ? { data: h.directory } : h.invites(),
  POST: h.post,
  DELETE: h.remove,
};
/** Lets the reads land. */
const land = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 5));
  });
const draw = async () => {
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await act(async () => {
    tree = create(
      <FrappClientProvider client={client as never} chapterId="council-1">
        <QueryClientProvider client={queries}>
          <FrappUi>
            <ChaptersScreen />
          </FrappUi>
        </QueryClientProvider>
      </FrappClientProvider>,
    );
  });
  await land();
};
const text = () => screenText(tree!);
const { press, find } = pressByLabel(() => tree!);

beforeEach(() => {
  vi.clearAllMocks();
  officers.chapters = OFFICERS;
  officers.enabled = [];
  h.permissions = ["*"];
  h.kind = "council";
  h.rows = ROWS;
  h.error = null;
  h.candidates = [];
  h.candidatesEnabled = [];
  h.chaptersEnabled = [];
  h.council = {
    verified: false,
    review: { status: "waiting", decided_at: null, notify_email: null },
    council_type: "ifc",
    name: "RPI IFC",
  };
  h.decide.mockResolvedValue({});
  h.invite.mockResolvedValue({});
  h.invites.mockReturnValue({ data: [] });
  h.directory = [];
  h.post.mockResolvedValue({ data: {} });
  h.remove.mockResolvedValue({});
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a council's Chapters on the phone", () => {
  it("says the school once and lists requests, members and invites", async () => {
    await draw();
    const shown = text();
    expect(shown).toContain(COPY.title);
    // The council's school is every chapter's: once, over the list (#8570).
    expect(shown.split("Rensselaer Polytechnic Institute")).toHaveLength(2);
    expect(shown).not.toContain("IFC Fraternity");
    expect(shown).toContain(COPY.requests);
    expect(shown).toContain("Sigma Tau");
    expect(shown).toContain(COPY.members);
    expect(shown).toContain("Northfield");
    // Pending approval: its invites haven't gone out (#8756).
    expect(shown).toContain(COPY.invitedHeld);
    expect(shown).not.toContain("Invited December 23");
    // A request says who asked, and when (#8916).
    expect(shown).toContain("Morgan Ellis, President · morgan@northfield.edu");
    expect(shown).toContain("Asked December 23");
    expect(shown).toContain("Omega Pi");
    // Pending approval is the notice's to say (#8756).
    expect(shown).toContain(COUNCIL_NOTICE_WORDS.pending);
  });

  it("calls them Invited once the council is approved (#8756)", async () => {
    h.council = {
      ...h.council,
      review: {
        status: "approved",
        decided_at: "2026-11-01T00:00:00Z",
        notify_email: null,
      },
    };
    await draw();
    expect(text()).toContain(COPY.invited);
    expect(text()).toContain("Invited December 23");
    expect(text()).not.toContain(COPY.invitedHeld);
    expect(text()).not.toContain(COUNCIL_NOTICE_WORDS.pending);
  });

  it("sends the Frapp team what it asked for (#8756)", async () => {
    h.council = {
      ...h.council,
      review: { status: "asked", decided_at: null, notify_email: null },
    };
    await draw();
    await press(COUNCIL_NOTICE_WORDS.answer);
    const field = tree!.root.findAll(
      (node) => typeof node.props.onChangeText === "function",
    )[0]!;
    await act(async () => field.props.onChangeText(" advisor@northfield.edu "));
    await press(COUNCIL_NOTICE_WORDS.send);
    expect(h.answer.mock.calls[0]?.[0]).toBe("advisor@northfield.edu");
  });

  it("marks a suspended member alone, in the warning colour, and says it (#8570)", async () => {
    await draw();
    const [word, ...more] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" && node.props.children === "Suspended",
    );
    expect(more).toHaveLength(0);
    expect(Object.assign({}, ...word!.props.style.flat()).color).toBe(
      color.warn,
    );
    expect(find("Theta Xi, Suspended", "onLongPress")).not.toHaveLength(0);
    expect(find("Northfield", "onLongPress")).not.toHaveLength(0);
  });

  it("accepts a request in one press, and asks before declining it", async () => {
    await draw();
    await press(`${COPY.accept}: Sigma Tau`);
    expect(h.decide).toHaveBeenCalledWith({
      linkId: "link-1",
      status: "accepted",
    });

    await press(`${COPY.decline}: Sigma Tau`);
    expect(text()).toContain(COPY.declineTitle("Sigma Tau"));
    expect(h.decide).toHaveBeenCalledTimes(1);
    await press(COPY.decline);
    expect(h.decide).toHaveBeenLastCalledWith({
      linkId: "link-1",
      status: "declined",
    });
  });

  it("suspends a member only once asked, and reinstates a suspended one in one step", async () => {
    await draw();
    await press(/More for Northfield|Northfield/);
    await press(COPY.suspend);
    expect(h.decide).not.toHaveBeenCalled();
    expect(text()).toContain(COPY.suspendTitle("Northfield"));
    await press(COPY.suspend);
    expect(h.decide).toHaveBeenCalledWith({
      linkId: "link-2",
      status: "suspended",
    });

    await press(/More for Theta Xi|Theta Xi/);
    await press(COPY.reinstate);
    expect(h.decide).toHaveBeenLastCalledWith({
      linkId: "link-3",
      status: "accepted",
    });
  });

  it("removes a member and cancels an invite, each asked first", async () => {
    await draw();
    await press(/More for Northfield|Northfield/);
    await press(COPY.remove);
    expect(text()).toContain(COPY.removeTitle("Northfield"));
    await press(COPY.remove);
    expect(h.decide).toHaveBeenCalledWith({
      linkId: "link-2",
      status: "ended",
    });

    await press(`${COPY.cancelInvite}: Omega Pi`);
    expect(text()).toContain(COPY.cancelInviteTitle("Omega Pi"));
    await press(COPY.cancelInvite);
    expect(h.decide).toHaveBeenLastCalledWith({
      linkId: "link-4",
      status: "ended",
    });
  });

  it("says the API's own sentence when a step is refused", async () => {
    h.decide.mockRejectedValue({
      code: "affiliation.invalid_transition",
      message: "That chapter already left.",
    });
    await draw();
    await press(`${COPY.accept}: Sigma Tau`);
    expect(h.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "That chapter already left." }),
    );
  });

  it("invites a chapter from its sheet, suggested ones first, read only once open", async () => {
    h.candidates = [
      {
        chapter: {
          id: "c-a",
          name: "Alpha Phi",
          ...listing,
          org_archetype: "npc",
        },
        offered: false,
      },
      {
        chapter: { id: "c-z", name: "Zeta Psi", ...listing, mark_text: "ZΨ" },
        offered: true,
      },
    ];
    await draw();
    expect(h.candidatesEnabled.every((enabled) => enabled === false)).toBe(
      true,
    );
    await press(COPY.invite);
    await land();
    const shown = text();
    expect(shown.indexOf(COPY.offered)).toBeLessThan(
      shown.indexOf(COPY.others),
    );
    expect(shown.indexOf("Zeta Psi")).toBeLessThan(shown.indexOf("Alpha Phi"));
    expect(shown).toContain("ZΨ");
    await press(/^Zeta Psi/);
    expect(h.invite).toHaveBeenCalledWith("c-z");
    expect(h.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: COPY.inviteHeld }),
    );
  });

  it("says so when no chapter at the school can be invited", async () => {
    await draw();
    await press(COPY.invite);
    await land();
    expect(text()).toContain(COPY.noCandidates);
  });

  describe("a chapter that isn't on Frapp yet (#9071)", () => {
    const delta = { directory_id: "dir-1", name: "Delta Phi", ...listing };
    const sent = {
      id: "ci-1",
      chapter: delta,
      email: "casey@northfield.edu" as string | null,
      chapter_id: null as string | null,
      created_at: "2026-12-24T12:00:00",
    };
    beforeEach(() => {
      h.council = { ...h.council, review: { status: "approved" } };
    });
    const field = () =>
      tree!.root.findAll(
        (node) => typeof node.props.onChangeText === "function",
      )[0]!;

    it("is in the same list, and is invited by an officer's email", async () => {
      h.directory = [delta];
      await draw();
      await press(COPY.invite);
      await land();
      expect(text()).toContain(COPY.notOnFrapp);
      await press(/^Delta Phi/);
      expect(text()).toContain("Invite Delta Phi");
      await act(async () => field().props.onChangeText("casey@northfield.edu"));
      await press(COPY.sendInvite);
      await land();
      expect(h.post).toHaveBeenCalledWith("/v1/council/chapters/invites", {
        body: { directory_id: "dir-1", email: "casey@northfield.edu" },
      });
      expect(h.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: COPY.inviteSent }),
      );
      expect(h.invite).not.toHaveBeenCalled();
    });

    it("is under Invited with its address, to change or cancel", async () => {
      h.invites.mockReturnValue({ data: [sent] });
      await draw();
      expect(text()).toContain("Delta Phi");
      expect(text()).toContain("casey@northfield.edu");
      expect(text()).toContain("Invited December 24");

      await press("More for Delta Phi");
      await press(COPY.changeEmail);
      expect(field().props.value).toBe("casey@northfield.edu");
      await act(async () => field().props.onChangeText("rusty@northfield.edu"));
      await press(COPY.sendInvite);
      await land();
      expect(h.post).toHaveBeenCalledTimes(1);

      await press("More for Delta Phi");
      await press(COPY.cancelInvite);
      expect(text()).toContain(COPY.cancelInviteTitle("Delta Phi"));
      await press(COPY.cancelInvite);
      expect(h.remove).toHaveBeenCalledWith(
        "/v1/council/chapters/invites/{inviteId}",
        { params: { path: { inviteId: "ci-1" } } },
      );
    });

    it("is invited as any other once somebody else set it up", async () => {
      h.invites.mockReturnValue({
        data: [{ ...sent, email: null, chapter_id: "chapter-7" }],
      });
      await draw();
      await press(`${COPY.sendInvite}: Delta Phi`);
      expect(h.invite).toHaveBeenCalledWith("chapter-7");
    });

    it("says the invites that couldn't be read, beside the ones that were", async () => {
      h.invites.mockReturnValue({ error: { status: 503 } });
      await draw();
      expect(text()).toContain(COPY.invitesFailedTitle);
      expect(text()).toContain("Omega Pi");
    });
  });

  it("shows a delegate the member chapters alone, with nothing to change", async () => {
    h.permissions = ["members:view"];
    await draw();
    const shown = text();
    expect(shown).toContain("Northfield");
    expect(shown).not.toContain("Sigma Tau");
    expect(shown).not.toContain("Omega Pi");
    expect(shown).toContain(COUNCIL_NOTICE_WORDS.pending);
    expect(find(COPY.invite)).toHaveLength(0);
    expect(find(/More for Northfield/)).toHaveLength(0);
  });

  it("leads each chapter with its own letters on a neutral tile, else its initials (#6071)", async () => {
    h.rows = [
      row("1", "Sigma Chi", "accepted", "council", { mark_text: "ΣΧ" }),
      row("3", "Northfield", "accepted"),
    ];
    await draw();
    const shown = text();
    expect(shown).toContain("ΣΧ");
    expect(shown).not.toContain("SC");
    expect(shown).toContain("NO");
    // Another chapter's mark, never in the council's colour.
    const tile = tree!.root.find(
      (node) =>
        node.props.accessibilityElementsHidden === true &&
        node.findAll((each) => each.props.children === "ΣΧ").length > 0,
    );
    const fill = [tile.props.style]
      .flat(Infinity)
      .reduce(
        (out: Record<string, unknown>, each) => ({ ...out, ...(each ?? {}) }),
        {},
      );
    expect(fill.backgroundColor).toBe(color.fillActive);
  });

  it("opens Invite delegates over the screen, from its header's menu", async () => {
    await draw();
    expect(h.inviteSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({ open: false }),
    );
    await press(/^More/);
    await press(COUNCIL_HOME_COPY.invite);
    expect(h.inviteSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({ open: true, chapterName: "RPI IFC" }),
    );
    // A council's settings stay on web (Paul, 2026-12-11).
    expect(find(COUNCIL_HOME_COPY.settings)).toHaveLength(0);
  });

  it("holds a member's menu while its step runs, and refuses a second press", async () => {
    let settle: (value: unknown) => void = () => undefined;
    h.decide.mockImplementation(
      () => new Promise((resolve) => (settle = resolve)),
    );
    await draw();
    await press(/More for Theta Xi|Theta Xi/);
    await press(COPY.reinstate);
    expect(h.decide).toHaveBeenCalledTimes(1);
    // The "..." is still there; its rows are held until the step settles.
    await press(/More for Theta Xi|Theta Xi/);
    await press(COPY.reinstate);
    expect(h.decide).toHaveBeenCalledTimes(1);
    await act(async () => settle({}));
  });

  it("tells a council member who can't read the list so, never a skeleton", async () => {
    h.permissions = [];
    await draw();
    expect(text()).toContain(COPY.noAccess);
    expect(h.chaptersEnabled.every((enabled) => enabled === false)).toBe(true);
  });

  it("says when there are no chapters yet", async () => {
    h.rows = [];
    await draw();
    expect(text()).toContain(EMPTY_PLACES.chapters.line);
  });

  it("shows a failed read with a way to try again", async () => {
    h.rows = undefined;
    h.error = new Error("offline");
    await draw();
    expect(text()).toContain(COPY.loadFailedTitle);
  });

  it("reads nothing in a chapter's space", async () => {
    h.kind = "chapter";
    await draw();
    expect(h.chaptersEnabled.every((enabled) => enabled === false)).toBe(true);
  });
});

describe("a council's Officers on the phone (#8921)", () => {
  it("shows who does a job in each chapter, and who has no one", async () => {
    h.council = { ...h.council, review: { status: "approved" } };
    await draw();
    expect(officers.enabled).not.toContain(true);
    await viewWord(() => tree!).pick("Officers");
    await viewWord(() => tree!).pick("President");
    for (const words of [
      "Northfield · Archon",
      "jordan@example.com",
      "Email not shared",
      "No one to email",
      "Not matched yet",
    ]) {
      expect(text()).toContain(words);
    }
    expect(find("Copy emails")).toBeTruthy();
    // One address on its own, for someone who shares it and nobody else.
    expect(find("More for Jordan Ellis")).not.toHaveLength(0);
    expect(find("More for Maya Kim")).toHaveLength(0);
  });

  it("gives way to Chapters when a notice opens the screen where it is", async () => {
    h.council = { ...h.council, review: { status: "approved" } };
    await draw();
    await viewWord(() => tree!).pick("Officers");
    expect(text()).not.toContain("Member chapters");
    await act(async () => tellOpenedAgain());
    expect(text()).toContain("Member chapters");
  });

  it("is not there before Frapp approves the council", async () => {
    await draw();
    expect(text()).not.toContain("Officers");
    expect(officers.enabled).not.toContain(true);
  });
});
