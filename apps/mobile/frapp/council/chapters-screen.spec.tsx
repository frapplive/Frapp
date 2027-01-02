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
  nav: vi.fn(),
  openUrl: vi.fn<(url: string) => Promise<unknown>>(),
  refetch: vi.fn<() => Promise<unknown>>(),
  /** One chapter's page, read over the stand-in client. */
  semester: vi.fn<() => unknown>(),
  recruitment: vi.fn<() => unknown>(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    FlatList: RenderingFlatList,
    Linking: { openURL: h.openUrl },
  };
});
vi.mock("@/frapp/shell/use-shell-nav", () => ({ useShellNav: () => h.nav }));
vi.mock("@repo/hooks/use-council-review", async (original) => ({
  ...(await original<typeof import("@repo/hooks/use-council-review")>()),
  useAnswerCouncilReview: () => ({ mutate: h.answer, isPending: false }),
}));
vi.mock("@repo/ui/phone/toast", () => ({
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
  fetchStatus: "idle",
  error,
  refetch: h.refetch,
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
}));
vi.mock("@repo/hooks/use-councils", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCouncil: () => ({ data: h.council }),
}));
/** Who the council can write to (#8921): the read is a stand-in. */
const officers = vi.hoisted(() => ({
  chapters: [] as CouncilChapterOfficers[],
  enabled: [] as boolean[],
  failed: false,
}));
vi.mock("@repo/hooks/use-council-officers", async (importOriginal) => {
  const { officersOfJob } = await import("@repo/hooks/council-officers");
  const { useState } = await import("react");
  return {
    ...(await importOriginal<object>()),
    useCouncilOfficers: ({ enabled }: { enabled: boolean }) => {
      officers.enabled.push(enabled);
      return enabled && !officers.failed
        ? { data: officers.chapters, isError: false }
        : { isError: officers.failed, refetch: vi.fn() };
    },
    useCouncilOfficerList: ({ enabled }: { enabled: boolean }) => {
      officers.enabled.push(enabled);
      const [job, setJob] = useState<CouncilJob>("Exec board");
      const { people, gaps, emails } = officersOfJob(officers.chapters, job);
      return {
        query: {
          data: enabled ? officers.chapters : undefined,
          isPending: !enabled,
          isError: false,
        },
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
import { useLocalSearchParams, useRouter } from "expo-router";
import ChaptersRoute from "@/app/(app)/council-chapters";
import { plateOf } from "@repo/theme/paper";
import { color } from "@repo/theme/phone";
import { councilChapterPath } from "@/frapp/shell/places";
import { CouncilChapterScreen } from "@/frapp/council/chapter-screen";
import { tellOpenedAgain } from "@/frapp/ui/opened-again";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { viewWord } from "@/test/view-word";
import { flatStyle } from "@/test/flat-style";

const listing = {
  org_archetype: "ifc",
  university: "Rensselaer Polytechnic Institute",
  mark_text: null as string | null,
  color: "#1e3a8a",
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
  chapter: { id, name, mark_text: null, color: "#1e3a8a" },
  jobs: [{ job: "President", state, people }],
});
const OFFICERS = [
  president("chapter-2", "Northfield", "matched", [
    {
      user_id: "u1",
      name: "Jordan Ellis",
      title: "Archon",
      email: "jordan@example.com",
      email_state: "shared",
    },
  ]),
  president("chapter-4", "Omega Pi", "own", [
    {
      user_id: "u2",
      name: "Maya Kim",
      title: "President",
      email: null,
      email_state: "off",
    },
  ]),
  president("chapter-3", "Theta Xi", "open"),
];

let tree: ReactTestRenderer | undefined;
/** The invites sent by email run on the real hooks, over a stand-in client. */
const client = {
  GET: async (path: string) =>
    path.endsWith("/candidates")
      ? { data: h.directory }
      : path.endsWith("/semester")
        ? h.semester()
        : path.endsWith("/counts")
          ? h.recruitment()
          : h.invites(),
  POST: h.post,
  DELETE: h.remove,
};
/** Lets the reads land. */
const land = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 5));
  });
const draw = async (screen = <ChaptersScreen />) => {
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await act(async () => {
    tree = create(
      <FrappClientProvider client={client as never} chapterId="council-1">
        <QueryClientProvider client={queries}>
          <FrappUi>{screen}</FrappUi>
        </QueryClientProvider>
      </FrappClientProvider>,
    );
  });
  await land();
};
const text = () => screenText(tree!);
const { press, longPress, find } = pressByLabel(() => tree!);

beforeEach(() => {
  vi.clearAllMocks();
  officers.chapters = OFFICERS;
  officers.enabled = [];
  officers.failed = false;
  h.refetch.mockResolvedValue({});
  h.openUrl.mockResolvedValue(true);
  h.semester.mockReturnValue({ data: [] });
  h.recruitment.mockReturnValue({
    data: { season: null, seasons: [], chapters: [], candidates: [] },
  });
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
    // A request says who asked (#8916).
    expect(shown).toContain("Morgan Ellis asked to join");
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
    expect(flatStyle(word!.props.style).color).toBe(color.warn);
    expect(find("Theta Xi, Suspended", "onLongPress")).not.toHaveLength(0);
    expect(find("Northfield", "onLongPress")).not.toHaveLength(0);
  });

  it("accepts a request in one press, from its card", async () => {
    await draw();
    await press(`${COPY.accept}: Sigma Tau`);
    expect(h.decide).toHaveBeenCalledWith({
      linkId: "link-1",
      status: "accepted",
    });
    expect(h.nav).not.toHaveBeenCalled();
  });

  it("opens each chapter's own page, a request's too", async () => {
    await draw();
    await press("Northfield");
    expect(h.nav).toHaveBeenLastCalledWith(councilChapterPath("chapter-2"));
    await press("Sigma Tau, Morgan Ellis asked to join");
    expect(h.nav).toHaveBeenLastCalledWith(councilChapterPath("chapter-1"));
  });

  it("puts the president under a member's name once approved, and never under a suspended one's", async () => {
    h.council = { ...h.council, review: { status: "approved" } };
    officers.chapters = [
      OFFICERS[0]!,
      { ...OFFICERS[0]!, chapter: { ...listing, id: "chapter-3", name: "" } },
    ];
    await draw();
    expect(find("Northfield, Jordan Ellis")).not.toHaveLength(0);
    expect(find("Theta Xi, Suspended")).not.toHaveLength(0);
  });

  it("lists thirty chapters", async () => {
    h.rows = Array.from({ length: 30 }, (_, at) =>
      row(`m${at}`, `Chapter number ${at + 1}`, "accepted"),
    );
    await draw();
    for (const at of [1, 30]) {
      expect(find(`Chapter number ${at}`)).not.toHaveLength(0);
    }
  });

  it("suspends a member only once asked, and reinstates a suspended one in one step", async () => {
    await draw();
    await longPress("Northfield");
    await press(COPY.suspend);
    expect(h.decide).not.toHaveBeenCalled();
    expect(text()).toContain(COPY.suspendTitle("Northfield"));
    await press(COPY.suspend);
    expect(h.decide).toHaveBeenCalledWith({
      linkId: "link-2",
      status: "suspended",
    });

    await longPress("Theta Xi, Suspended");
    await press(COPY.reinstate);
    expect(h.decide).toHaveBeenLastCalledWith({
      linkId: "link-3",
      status: "accepted",
    });
  });

  it("removes a member and cancels an invite, each asked first", async () => {
    await draw();
    await longPress("Northfield");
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
    expect(find("Northfield", "onLongPress")).toHaveLength(0);
    // Nor anything more of a chapter than its name.
    expect(find("Northfield")).toHaveLength(0);
  });

  it("leads each chapter with its own letters on its own color, else its initials (#6071)", async () => {
    h.rows = [
      row("1", "Sigma Chi", "accepted", "council", { mark_text: "ΣΧ" }),
      row("3", "Northfield", "accepted"),
    ];
    await draw();
    const shown = text();
    expect(shown).toContain("ΣΧ");
    expect(shown).not.toContain("SC");
    expect(shown).toContain("NO");
    // Another chapter's mark, never in the council's color.
    const tile = tree!.root.find(
      (node) =>
        node.props.accessibilityElementsHidden === true &&
        node.findAll((each) => each.props.children === "ΣΧ").length > 0,
    );
    expect(flatStyle(tile.props.style).backgroundColor).toBe(
      plateOf(listing.color).stub,
    );
  });

  it("opens Invite delegates over the screen, from its header", async () => {
    await draw();
    expect(h.inviteSheet).toHaveBeenLastCalledWith(
      expect.objectContaining({ open: false }),
    );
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
    await longPress("Theta Xi, Suspended");
    await press(COPY.reinstate);
    expect(h.decide).toHaveBeenCalledTimes(1);
    // The "..." is still there; its rows are held until the step settles.
    await longPress("Theta Xi, Suspended");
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
    // Nor says it has no chapters before the space is known.
    expect(text()).not.toContain(EMPTY_PLACES.chapters.line);
    expect(h.chaptersEnabled.every((enabled) => enabled === false)).toBe(true);
  });
});

describe("a council's Officers on the phone (#8921)", () => {
  it("shows who does a job in each chapter, and who has no one", async () => {
    h.council = { ...h.council, review: { status: "approved" } };
    await draw();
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

  it("is what a link to it opens", async () => {
    h.council = { ...h.council, review: { status: "approved" } };
    vi.mocked(useLocalSearchParams).mockReturnValueOnce({ view: "officers" });
    await draw(<ChaptersRoute />);
    expect(text()).not.toContain("Member chapters");
    expect(find("Copy emails")).toBeTruthy();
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

describe("one of a council's chapters on the phone (#9148)", () => {
  const event = (id: string, name: string, needed: number, here: number) => ({
    id,
    name,
    starts_at: "2026-12-08T23:00:00Z",
    needed,
    here,
  });
  /** What the parts round this name are painted. */
  const plateColors = (name: string) =>
    tree!.root
      .findAll(
        (node) =>
          node.findAll(
            (each) =>
              each.props.accessibilityRole === "header" &&
              each.props.children === name,
          ).length > 0,
      )
      .map((node) => flatStyle(node.props.style).backgroundColor);
  const open = async (id: string) => {
    await draw(<CouncilChapterScreen chapterId={id} />);
    await land();
  };
  beforeEach(() => {
    h.council = { ...h.council, review: { status: "approved" } };
    h.semester.mockReturnValue({
      data: [
        event("e1", "Presidents' meeting", 1, 1),
        event("e2", "Scholarship dinner", 10, 5),
      ],
    });
    h.recruitment.mockReturnValue({
      data: {
        season: { term: "Fall 2026", closes_at: "2099-01-01T00:00:00Z" },
        signed_up: 40,
        chapters: [
          {
            chapter_id: "chapter-2",
            name: "Northfield",
            mark_text: null,
            color: listing.color,
            invited: false,
            interested: 14,
            bids: 3,
            bids_out: 1,
            joined: 0,
          },
        ],
      },
    });
  });

  it("says how a member is doing, who its officers are, and its semester", async () => {
    await open("chapter-2");
    for (const words of [
      "Northfield",
      "Council events",
      "1 of 2 full",
      "Picked by",
      "14 candidates",
      "Bids out",
      "Joined",
      "Officers",
      "President",
      "This semester",
      "5 of 10",
    ]) {
      expect(text()).toContain(words);
    }
    expect(plateColors("Northfield")).toContain(plateOf(listing.color).stub);
  });

  it("emails its officers together, and one from their face", async () => {
    await open("chapter-2");
    await press("Email officers");
    expect(h.openUrl).toHaveBeenLastCalledWith("mailto:jordan@example.com");
    await press("Jordan Ellis, President, jordan@example.com");
    await press("Email");
    expect(h.openUrl).toHaveBeenCalledTimes(2);
  });

  it("says when the phone has no email app", async () => {
    h.openUrl.mockRejectedValue(new Error("none"));
    await open("chapter-2");
    await press("Email officers");
    expect(h.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Couldn't open your email app." }),
    );
  });

  it("offers no email of an officer who keeps theirs back, or of nobody", async () => {
    officers.chapters = [
      president("chapter-2", "Northfield", "own", OFFICERS[1]!.jobs[0]!.people),
    ];
    await open("chapter-2");
    expect(text()).toContain("Maya");
    expect(find("Email officers")).toHaveLength(0);
    expect(find(/^Maya Kim/)).toHaveLength(0);
    expect(text()).toContain("Email not shared");
  });

  it("says why there is nobody to write to", async () => {
    officers.chapters = [president("chapter-2", "Northfield", "open")];
    await open("chapter-2");
    expect(text()).toContain("No one to email");
    expect(text()).toContain("Not matched yet");
  });

  it("asks before suspending it, from its own menu", async () => {
    await open("chapter-2");
    await press("More for Northfield");
    await press(COPY.suspend);
    expect(h.decide).not.toHaveBeenCalled();
    expect(text()).toContain(COPY.suspendTitle("Northfield"));
    await press(COPY.suspend);
    expect(h.decide).toHaveBeenCalledWith({
      linkId: "link-2",
      status: "suspended",
    });
  });

  it("answers a request: who asked, Accept, and Decline asked first", async () => {
    await open("chapter-1");
    for (const words of [
      "Asked to join",
      "Morgan Ellis, President",
      "morgan@northfield.edu",
      "December 23",
    ]) {
      expect(text()).toContain(words);
    }
    expect(h.semester).not.toHaveBeenCalled();
    await press(COPY.decline);
    expect(text()).toContain(COPY.declineTitle("Sigma Tau"));
    expect(h.decide).not.toHaveBeenCalled();
    await press(COPY.accept);
    expect(h.decide).toHaveBeenCalledWith({
      linkId: "link-1",
      status: "accepted",
    });
  });

  it("goes back once a decline has gone through, and stays when it hasn't", async () => {
    vi.mocked(useRouter().canGoBack).mockReturnValue(true);
    const decline = async () => {
      await open("chapter-1");
      await press(COPY.decline);
      // The question's own Decline, over the page's.
      await act(async () => find(COPY.decline).at(-1)!.props.onPress());
      await land();
    };
    h.decide.mockRejectedValueOnce(new Error("no"));
    await decline();
    expect(useRouter().back).not.toHaveBeenCalled();
    act(() => tree?.unmount());
    await decline();
    expect(useRouter().back).toHaveBeenCalledTimes(1);
  });

  it("says when an invited one was, and asks before cancelling", async () => {
    await open("chapter-4");
    expect(text()).toContain("December 23");
    await press(COPY.cancelInvite);
    expect(text()).toContain(COPY.cancelInviteTitle("Omega Pi"));
  });

  it("says a suspended one is, with nobody of it to write to", async () => {
    await open("chapter-3");
    expect(text()).toContain("Suspended");
    expect(text()).not.toContain("Officers");
    expect(find("Email officers")).toHaveLength(0);
  });

  it("says one it doesn't have isn't in the council, once read again", async () => {
    await open("chapter-99");
    expect(text()).toContain("This chapter isn't in your council.");
    expect(h.refetch).toHaveBeenCalled();
  });

  it("tells someone who can't read the chapters so", async () => {
    h.permissions = [];
    await open("chapter-2");
    expect(text()).toContain(COPY.noAccess);
    expect(h.chaptersEnabled).not.toContain(true);
  });

  it("says what didn't load in its place, and keeps the rest", async () => {
    h.semester.mockReturnValue({ error: { status: 503 } });
    officers.failed = true;
    await open("chapter-2");
    expect(text()).toContain("Couldn't load this semester");
    expect(text()).toContain("Couldn't load the officers");
    expect(text()).toContain("14 candidates");
  });
});
