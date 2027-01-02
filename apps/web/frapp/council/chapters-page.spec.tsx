import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { plateOf } from "@repo/theme/paper";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  councilEventWebHref,
  EMPTY_PLACES,
  nothingMatchesLine,
} from "@repo/validation";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { readBox } from "../shell/box";
import { partsOf } from "../shell/opens-as";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import type { CouncilChapterOfficers } from "@repo/hooks/council-officers";
import type { CouncilJob } from "@repo/validation";

/** A council's Chapters in the new Frapp (3H step 3, #7695). */
const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  kind: "council" as "chapter" | "council",
  chapters: {
    data: undefined as unknown,
    isPending: false,
    isError: false,
    isFetching: false,
    error: null as unknown,
  },
  candidates: [] as unknown[],
  council: { verified: false, council_type: "ifc", name: "RPI IFC" } as
    Record<string, unknown> | undefined,
  decide: vi.fn(),
  invite: vi.fn(),
  refetch: vi.fn(),
  chaptersEnabled: [] as (boolean | undefined)[],
  /** What the council invited by email (#9071), and who it can. */
  invites: vi.fn<() => unknown>(),
  directory: [] as unknown[],
  directoryRead: vi.fn<() => unknown>(),
  post: vi.fn(),
  remove: vi.fn(),
  /** One chapter's page, read over the stand-in client. */
  semester: vi.fn<() => unknown>(),
  recruitment: vi.fn<() => unknown>(),
  model: "open_bidding" as string,
}));

vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/hooks")>();
  return {
    ...actual,
    // The Settings window's own rule, from this spec's grants.
    useSettingsPages: () => ({
      pages: actual.settingsPagesFor({
        permissions: state.permissions,
        platform: "web",
        council: state.kind === "council",
        newSettings: true,
      }),
    }),
    useCurrentChapter: () => ({
      data: {
        id: "council-1",
        name: "RPI IFC",
        kind: state.kind,
        university: "Rensselaer Polytechnic Institute",
      },
    }),
  };
});

vi.mock("@repo/hooks/use-councils", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCouncil: () => ({ data: state.council }),
}));

/** Who the council can write to (#8921): the read is a stand-in. */
const officers = vi.hoisted(() => ({
  chapters: [] as CouncilChapterOfficers[],
  enabled: [] as boolean[],
  failed: false,
  retry: vi.fn(),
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
        : { isError: officers.failed, refetch: officers.retry };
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

// The page's presses run through `useCouncilChapterSteps`, which reads the
// mutations from their own module.
vi.mock("@repo/hooks/use-council-chapters", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/use-council-chapters")
  >()),
  useCouncilChapters: (options?: { enabled?: boolean }) => {
    state.chaptersEnabled.push(options?.enabled);
    return { ...state.chapters, refetch: state.refetch };
  },
  useDecideCouncilChapter: () => ({ mutateAsync: state.decide }),
  useInviteChapter: () => ({ mutateAsync: state.invite, isPending: false }),
  useCouncilInviteCandidates: () => ({
    data: state.candidates,
    isPending: false,
    isError: false,
  }),
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: state.permissions,
      enabledModules: {},
      kind: state.kind,
      recruitmentModel: state.model,
    },
  }),
}));

// The Directory's invite has its own spec; here it says whether it's open.
vi.mock("../directory/invite-dialog", () => ({
  InviteDialog: ({ open }: { open: boolean }) =>
    open ? <p>inviting delegates</p> : null,
}));

const { ChaptersPage } = await import("./chapters-page");
const { ChapterRecord } = await import("./chapter-record");
const { FrappClientProvider } = await import("@repo/hooks");

/** The invites sent by email run on the real hooks, over a stand-in client. */
const client = {
  GET: async (path: string) =>
    path.endsWith("/candidates")
      ? state.directoryRead()
      : path.endsWith("/semester")
        ? state.semester()
        : path.endsWith("/counts")
          ? state.recruitment()
          : state.invites(),
  POST: state.post,
  DELETE: state.remove,
};
/** The page under the chapter it opens; anything else has only its name. */
const draw = (at = "/chapters", form?: "narrow") => {
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return inShell({
    at,
    form,
    draw: ({ address }) => {
      if (address.startsWith("/chapters?chapter=")) return <ChapterRecord />;
      if (partsOf(address).pathname === "/chapters") return <ChaptersPage />;
      return (
        <Pane>
          <PaneHeader title={address} />
        </Pane>
      );
    },
    wrapper: ({ children }) => (
      <FrappClientProvider client={client as never} chapterId="council-1">
        <QueryClientProvider client={queries}>{children}</QueryClientProvider>
      </FrappClientProvider>
    ),
  });
};
const list = () => screen.getByRole("heading", { level: 1, name: "Chapters" });
const press = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));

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
) {
  return {
    chapter: { id: `chapter-${id}`, name, ...listing },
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

// A date is said without its year only in that year.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  officers.chapters = OFFICERS;
  officers.enabled = [];
  officers.failed = false;
  state.permissions = ["*"];
  state.kind = "council";
  state.chapters = {
    data: ROWS,
    isPending: false,
    isError: false,
    isFetching: false,
    error: null,
  };
  state.candidates = [];
  state.council = { verified: false, council_type: "ifc", name: "RPI IFC" };
  state.decide.mockResolvedValue({});
  state.invite.mockResolvedValue({});
  state.chaptersEnabled = [];
  state.refetch.mockResolvedValue({});
  state.semester.mockReturnValue({ data: [] });
  state.recruitment.mockReturnValue({
    data: { season: null, seasons: [], chapters: [], candidates: [] },
  });
  state.model = "open_bidding";
  state.invites.mockReturnValue({ data: [] });
  state.directory = [];
  state.directoryRead.mockImplementation(() => ({ data: state.directory }));
  state.post.mockResolvedValue({ data: {} });
  state.remove.mockResolvedValue({});
});

function section(title: RegExp) {
  return screen.getByText(title).closest("section") as HTMLElement;
}

describe("a council's Chapters", () => {
  it("says the school once and lists requests, members and invites", () => {
    draw();
    expect(
      screen.getByRole("heading", { level: 1, name: "Chapters" }),
    ).toBeInTheDocument();
    // The council's school is every chapter's: once, in the header (#8570).
    expect(
      screen.getAllByText(/Rensselaer Polytechnic Institute/),
    ).toHaveLength(1);
    expect(screen.queryByText(/IFC Fraternity/)).toBeNull();
    expect(
      within(section(/Waiting on you/)).getByText("Sigma Tau"),
    ).toBeTruthy();
    const members = section(/Member chapters/);
    expect(within(members).getByText("Northfield")).toBeTruthy();
    // The one suspended member says so, in the warning colour.
    const standing = within(members).getByText("Suspended");
    expect(standing.closest(".fr\\:text-warn")).not.toBeNull();
    expect(standing.closest("[role=listitem]")).toHaveTextContent("Theta Xi");
    expect(within(section(/^Invited$/)).getByText("Omega Pi")).toBeTruthy();
  });

  it("says who asked on a request, and when on an invite (#8916)", () => {
    draw();
    const waiting = section(/Waiting on you/);
    expect(waiting).toHaveTextContent("Morgan Ellis");
    expect(waiting).toHaveTextContent("Asked December 23");
    const invited = section(/^Invited$/);
    expect(invited).toHaveTextContent(/Invited December 23/);
    expect(invited).not.toHaveTextContent("Morgan Ellis");
  });

  it("says a pending council's invites haven't gone out (#8756)", () => {
    state.council = {
      ...state.council,
      review: { status: "waiting", decided_at: null, notify_email: null },
    } as typeof state.council;
    draw();
    expect(
      within(section(/^Waiting to go out$/)).getByText("Omega Pi"),
    ).toBeTruthy();
    expect(screen.queryByText(/Invited December 23/)).toBeNull();
  });

  it("leads each chapter with its own letters on its own color, else its initials (#6071)", () => {
    state.chapters.data = [
      {
        ...row("1", "Sigma Chi", "accepted"),
        chapter: {
          ...row("1", "Sigma Chi", "accepted").chapter,
          mark_text: "ΣΧ",
        },
      },
      row("3", "Northfield", "accepted"),
    ];
    draw();
    const members = section(/Member chapters/);
    const letters = within(members).getByText("ΣΧ");
    expect(within(members).queryByText("SC")).toBeNull();
    expect(within(members).getByText("NO")).toBeTruthy();
    // Another chapter's mark, never in the council's color.
    const tile = letters.parentElement!;
    expect(tile.className).not.toContain("--tone-accent");
    expect(tile.style.backgroundColor).not.toBe("");
  });

  it('opens a member\'s steps on a right click too, as its "..." does (#8570)', async () => {
    draw();
    const members = section(/Member chapters/);
    fireEvent.contextMenu(
      within(members).getByText("Northfield").closest("[role=listitem]")!,
    );
    expect(
      await screen.findByRole("menuitem", { name: /Suspend/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Remove/ }),
    ).toBeInTheDocument();
  });

  it("accepts a request with its one button", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "Accept: Sigma Tau" }),
    );
    expect(state.decide).toHaveBeenCalledWith({
      linkId: "link-1",
      status: "accepted",
    });
  });

  it("asks before removing a member chapter", async () => {
    const user = userEvent.setup();
    draw();
    await user.click(
      screen.getByRole("button", { name: "More for Northfield" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /Remove from council/ }),
    );
    expect(state.decide).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Remove Northfield from the council?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Remove from council" }),
    );
    expect(state.decide).toHaveBeenCalledWith({
      linkId: "link-2",
      status: "ended",
    });
  });

  it("asks before suspending, and reinstates a suspended one at once", async () => {
    const user = userEvent.setup();
    draw();
    await user.click(
      screen.getByRole("button", { name: "More for Northfield" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /Suspend/ }));
    const dialog = await screen.findByRole("dialog", {
      name: "Suspend Northfield?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Suspend" }));
    expect(state.decide).toHaveBeenLastCalledWith({
      linkId: "link-2",
      status: "suspended",
    });

    await user.click(screen.getByRole("button", { name: "More for Theta Xi" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /Reinstate/ }),
    );
    expect(state.decide).toHaveBeenLastCalledWith({
      linkId: "link-3",
      status: "accepted",
    });
  });

  it('keeps a row\'s "..." in place, its steps held, while its answer is on its way (#8570)', async () => {
    let land: (value: unknown) => void = () => {};
    state.decide.mockReturnValue(new Promise((resolve) => (land = resolve)));
    const user = userEvent.setup();
    draw();
    const more = screen.getByRole("button", { name: "More for Northfield" });
    await user.click(more);
    await user.click(await screen.findByRole("menuitem", { name: /Suspend/ }));
    const dialog = await screen.findByRole("dialog", {
      name: "Suspend Northfield?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Suspend" }));
    // The same button, never a new one: focus stays where it was.
    expect(screen.getByRole("button", { name: "More for Northfield" })).toBe(
      more,
    );
    await user.click(more);
    for (const name of [/Suspend/, /Remove from council/]) {
      const step = await screen.findByRole("menuitem", { name });
      expect(step).toHaveAttribute("aria-disabled", "true");
    }
    land({});
    await waitFor(() =>
      expect(
        screen.getByRole("menuitem", { name: /Suspend/ }),
      ).not.toHaveAttribute("aria-disabled", "true"),
    );
    expect(state.decide).toHaveBeenCalledTimes(1);
  });

  it("asks before cancelling an invite, from a quiet button", async () => {
    const user = userEvent.setup();
    draw();
    expect(
      screen.queryByRole("button", { name: "More for Omega Pi" }),
    ).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Cancel invite: Omega Pi" }),
    );
    expect(state.decide).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Cancel the invite to Omega Pi?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Cancel invite" }),
    );
    expect(state.decide).toHaveBeenCalledWith({
      linkId: "link-4",
      status: "ended",
    });
  });

  it("invites a chapter from the header's list, suggested ones first", async () => {
    state.candidates = [
      {
        chapter: { id: "chapter-9", name: "Delta Rho", ...listing },
        offered: false,
      },
      {
        chapter: {
          id: "chapter-8",
          name: "Alpha Kappa",
          ...listing,
          mark_text: "AK·Δ",
        },
        offered: true,
      },
    ];
    const user = userEvent.setup();
    draw();
    await user.click(screen.getByRole("button", { name: "Invite a chapter" }));
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining("Alpha Kappa"),
      expect.stringContaining("Delta Rho"),
    ]);
    // Each by its own mark (#6071): its letters, else its initials.
    expect(options[0]!.textContent).toContain("AK·Δ");
    expect(options[1]!.textContent).toContain("DR");
    await user.click(options[1]!);
    expect(state.invite).toHaveBeenCalledWith("chapter-9");
  });

  it("says a search found nothing, and that part of the list is missing", async () => {
    state.candidates = [
      {
        chapter: { id: "chapter-9", name: "Delta Rho", ...listing },
        offered: false,
      },
    ];
    state.directoryRead.mockImplementation(() => ({
      error: { statusCode: 500 },
      response: { status: 500 },
    }));
    const user = userEvent.setup();
    draw();
    await user.click(screen.getByRole("button", { name: "Invite a chapter" }));
    await user.type(await screen.findByRole("combobox"), "zeta");
    expect(screen.queryAllByRole("option")).toEqual([]);
    expect(
      await screen.findByText("Some chapters didn't load."),
    ).toBeInTheDocument();
    expect(screen.getByText(nothingMatchesLine("zeta"))).toBeInTheDocument();
  });

  describe("a chapter that isn't on Frapp yet (#9071)", () => {
    const delta = {
      directory_id: "dir-1",
      name: "Delta Phi",
      ...listing,
    };
    const sent = {
      id: "ci-1",
      chapter: delta,
      email: "casey@northfield.edu",
      chapter_id: null as string | null,
      created_at: "2026-12-24T12:00:00",
    };
    beforeEach(() => {
      state.council = {
        council_type: "ifc",
        name: "RPI IFC",
        review: { status: "approved" },
      };
    });

    it("is in the same list, and is invited by an officer's email", async () => {
      state.directory = [delta];
      const user = userEvent.setup();
      draw();
      await user.click(
        screen.getByRole("button", { name: "Invite a chapter" }),
      );
      await user.click(
        await screen.findByRole("option", { name: /Delta Phi/ }),
      );
      const dialog = await screen.findByRole("dialog", {
        name: "Invite Delta Phi",
      });
      const field = within(dialog).getByLabelText("Officer's email");
      await user.type(field, "casey@northfield.edu{Enter}");
      expect(state.post).toHaveBeenCalledWith("/v1/council/chapters/invites", {
        body: { directory_id: "dir-1", email: "casey@northfield.edu" },
      });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(state.invite).not.toHaveBeenCalled();
    });

    it("is under Invited with its address, to change or cancel", async () => {
      state.invites.mockReturnValue({ data: [sent] });
      const user = userEvent.setup();
      draw();
      expect(await screen.findByText("Delta Phi")).toBeInTheDocument();
      const invited = section(/^Invited$/);
      expect(invited).toHaveTextContent("casey@northfield.edu");
      expect(invited).toHaveTextContent("Invited December 24");

      const more = screen.getByRole("button", { name: "More for Delta Phi" });
      await user.click(more);
      await user.click(
        await screen.findByRole("menuitem", { name: "Change email" }),
      );
      const change = await screen.findByRole("dialog", {
        name: "Invite Delta Phi",
      });
      expect(within(change).getByLabelText("Officer's email")).toHaveValue(
        "casey@northfield.edu",
      );
      await user.click(within(change).getByRole("button", { name: "Cancel" }));

      await user.click(more);
      await user.click(
        await screen.findByRole("menuitem", { name: "Cancel invite" }),
      );
      const dialog = await screen.findByRole("dialog", {
        name: "Cancel the invite to Delta Phi?",
      });
      await user.click(
        within(dialog).getByRole("button", { name: "Cancel invite" }),
      );
      expect(state.remove).toHaveBeenCalledWith(
        "/v1/council/chapters/invites/{inviteId}",
        { params: { path: { inviteId: "ci-1" } } },
      );
    });

    it("is invited as any other once somebody else set it up", async () => {
      state.invites.mockReturnValue({
        data: [{ ...sent, email: null, chapter_id: "chapter-7" }],
      });
      draw();
      await userEvent.click(
        await screen.findByRole("button", { name: "Invite: Delta Phi" }),
      );
      expect(state.invite).toHaveBeenCalledWith("chapter-7");
    });

    it("says the invites that couldn't be read, beside the ones that were", async () => {
      state.invites.mockReturnValue({ error: { status: 503 } });
      draw();
      expect(
        await screen.findByText("Couldn't load your invites"),
      ).toBeInTheDocument();
      expect(screen.getByText("Omega Pi")).toBeInTheDocument();
      state.invites.mockReturnValue({ data: [sent] });
      await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
      expect(await screen.findByText("Delta Phi")).toBeInTheDocument();
    });

    it("is not a delegate's to see", () => {
      state.permissions = ["members:view"];
      draw();
      expect(state.invites).not.toHaveBeenCalled();
    });
  });

  it("opens Invite delegates and Council settings from its menu", async () => {
    const user = userEvent.setup();
    draw();
    await user.click(screen.getByRole("button", { name: "More for Chapters" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /Invite delegates/ }),
    );
    expect(screen.getByText("inviting delegates")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "More for Chapters" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /Council settings/ }),
    );
    expect(shown().address).toBe("/settings/chapter");
  });

  it("shows a delegate the member chapters alone, with nothing to do", () => {
    state.permissions = ["members:view"];
    draw();
    expect(screen.getByText("Northfield")).toBeInTheDocument();
    expect(screen.queryByText("Sigma Tau")).toBeNull();
    expect(screen.queryByText("Omega Pi")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Invite a chapter" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /More for/ })).toBeNull();
  });

  it("says when there are no chapters yet", () => {
    state.chapters.data = [];
    draw();
    expect(screen.getByText(EMPTY_PLACES.chapters.line)).toBeTruthy();
  });

  it("draws a skeleton while loading and a retry when the read fails", async () => {
    state.chapters = {
      data: undefined,
      isPending: true,
      isError: false,
      isFetching: true,
      error: null,
    };
    const { unmount } = draw();
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");

    state.chapters = {
      data: undefined,
      isPending: false,
      isError: true,
      isFetching: false,
      error: { status: 503 },
    };
    unmount();
    draw();
    expect(screen.getByText("Couldn't load your chapters")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("never reads a council route in a chapter's space", () => {
    state.kind = "chapter";
    state.chapters = { ...state.chapters, data: undefined, isPending: true };
    draw();
    // Nor says it has no chapters before the space is known.
    expect(screen.queryByText(EMPTY_PLACES.chapters.line)).toBeNull();
    expect(state.chaptersEnabled.every((enabled) => enabled === false)).toBe(
      true,
    );
    expect(
      screen.queryByRole("button", { name: "Invite a chapter" }),
    ).toBeNull();
  });
});

describe("the chapters' rows and cards (#9148)", () => {
  const approved = {
    review: { status: "approved" },
    council_type: "ifc",
    name: "RPI IFC",
  };

  it("puts the president under a member's name, and nothing where there is none", () => {
    state.council = approved;
    draw();
    const members = section(/Member chapters/);
    const item = (name: string) =>
      within(members).getByText(name).closest("[role=listitem]")!;
    expect(item("Northfield")).toHaveTextContent("Jordan Ellis");
    expect(item("Theta Xi")).toHaveTextContent(/Theta Xi\s*Suspended/);
  });

  it("opens a chapter at the side, and another in its place", async () => {
    draw();
    await userEvent.click(screen.getByRole("link", { name: "Northfield" }));
    const opened = await screen.findByRole("region", { name: "Northfield" });
    expect(spotOf(opened)).toBe("side");
    expect(spotOf(list())).toBe("middle");
    await userEvent.click(screen.getByRole("link", { name: /^Sigma Tau/ }));
    expect(
      spotOf(await screen.findByRole("region", { name: "Sigma Tau" })),
    ).toBe("side");
    await press(/^Close/);
    expect(shown()).toMatchObject({ address: "/chapters", over: null });
  });

  it("opens nothing for a delegate who may read only the names", () => {
    state.permissions = ["members:view"];
    state.model = "none";
    draw();
    expect(screen.getByText("Northfield")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Northfield" })).toBeNull();
  });

  it("lists thirty chapters", () => {
    state.chapters.data = Array.from({ length: 30 }, (_, at) =>
      row(`m${at}`, `Chapter number ${at + 1}`, "accepted"),
    );
    draw();
    expect(
      within(section(/Member chapters/)).getAllByRole("listitem"),
    ).toHaveLength(30);
  });
});

describe("a council's Officers (#8921)", () => {
  const approved = {
    review: { status: "approved" },
    council_type: "ifc",
    name: "RPI IFC",
  };

  it("shows who does a job in each chapter, and who has no one", async () => {
    state.council = approved;
    draw();
    await userEvent.click(screen.getByRole("tab", { name: "Officers" }));
    await userEvent.click(screen.getByRole("button", { name: "President" }));

    const people = screen
      .getByRole("heading", { name: /^President/ })
      .closest("section") as HTMLElement;
    expect(within(people).getByText("Northfield · Archon")).toBeVisible();
    expect(within(people).getByText("jordan@example.com")).toBeVisible();
    expect(within(people).getByText("Email not shared")).toBeVisible();
    const gaps = section(/^No one to email$/);
    expect(within(gaps).getByText("Theta Xi")).toBeVisible();
    expect(within(gaps).getByText("Not matched yet")).toBeVisible();
    // Copy emails takes Invite's place while they show.
    expect(screen.getByRole("button", { name: "Copy emails" })).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Invite a chapter" }),
    ).toBeNull();
    // A name is the way to their card, which is read at their own chapter.
    await userEvent.click(within(people).getByText("Jordan Ellis"));
    expect(readBox()).toMatchObject({
      kind: "person",
      userId: "u1",
      chapterId: "chapter-2",
      // What the row says goes with it: the two may not be able to chat.
      known: {
        name: "Jordan Ellis",
        title: "Archon",
        chapter: { name: "Northfield" },
        email: "jordan@example.com",
        shared: true,
      },
    });
  });

  it("is a step in the address, which a link opens and Back takes off", async () => {
    state.council = approved;
    const on = () => screen.getByRole("tab", { selected: true }).textContent;
    const link = draw("/chapters?view=officers");
    expect(on()).toBe("Officers");
    link.unmount();
    draw();
    await userEvent.click(screen.getByRole("tab", { name: "Officers" }));
    expect(shown().address).toBe("/chapters?view=officers");
    await goBack();
    expect(shown().address).toBe("/chapters");
    expect(on()).toBe("Chapters");
  });

  it("is not there for a delegate, or before Frapp approves the council", () => {
    state.council = { ...approved, review: { status: "waiting" } };
    const { unmount } = draw();
    expect(screen.queryByRole("tab", { name: "Officers" })).toBeNull();
    unmount();
    state.council = approved;
    state.permissions = ["members:view"];
    draw();
    expect(screen.queryByRole("tab", { name: "Officers" })).toBeNull();
    expect(officers.enabled).not.toContain(true);
  });
});

describe("one chapter, opened (#9148)", () => {
  const event = (id: string, name: string, needed: number, here: number) => ({
    id,
    name,
    starts_at: "2026-12-08T23:00:00Z",
    needed,
    here,
  });
  const counts = {
    chapter_id: "chapter-2",
    name: "Northfield",
    mark_text: null,
    color: "#1e3a8a",
    invited: false,
    interested: 14,
    bids: 3,
    bids_out: 1,
    joined: 0,
  };
  const season = (closes_at: string) => ({
    data: {
      season: { term: "Fall 2026", closes_at },
      signed_up: 40,
      chapters: [counts],
    },
  });
  const openedAt = async (id: string, form?: "narrow") => {
    draw(`/chapters?chapter=${id}`, form);
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    const { name } = ROWS.find(({ chapter }) => chapter.id === id)!.chapter;
    return within(screen.getByRole("region", { name }));
  };
  /** "Picked by14 candidates": a line of its card, label then value. */
  const line = (pane: ReturnType<typeof within>, label: string) =>
    pane.getByText(label).parentElement!.parentElement!.textContent;

  beforeEach(() => {
    state.council = {
      review: { status: "approved" },
      council_type: "ifc",
      name: "RPI IFC",
    };
    officers.chapters = OFFICERS;
    state.semester.mockReturnValue({
      data: [
        event("e1", "Presidents' meeting", 1, 1),
        event("e2", "Scholarship dinner", 10, 5),
        event("e3", "Council dinner", 0, 4),
      ],
    });
    state.recruitment.mockReturnValue(season("2099-01-01T00:00:00Z"));
  });

  it("says how a member is doing, who to write to, and its semester", async () => {
    const pane = await openedAt("chapter-2");
    const name = pane.getByRole("heading", { name: "Northfield", level: 2 });
    expect(name).toBeVisible();
    expect(name.closest("[style]")).toHaveStyle({
      backgroundColor: plateOf(listing.color).stub,
    });
    // An event that asked nothing of it isn't one it can be short on.
    expect(line(pane, "Council events")).toBe("Council events1 of 2 full");
    expect(line(pane, "Picked by")).toBe("Picked by14 candidates");
    expect(line(pane, "Bids out")).toBe("Bids out1");
    expect(line(pane, "Joined")).toBe("Joined0");
    expect(pane.getByRole("link", { name: "Email officers" })).toHaveAttribute(
      "href",
      "mailto:jordan@example.com",
    );
    expect(
      pane.getByRole("link", { name: "Email Jordan Ellis" }),
    ).toHaveAttribute("href", "mailto:jordan@example.com");
    expect(pane.getByText("5 of 10")).toBeVisible();
    expect(pane.getByLabelText("Short")).toBeVisible();
    expect(pane.queryByText("Council dinner")).toBeNull();
  });

  it("asks before suspending it, from its own menu", async () => {
    const pane = await openedAt("chapter-2");
    await userEvent.click(
      pane.getByRole("button", { name: "More for Northfield" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Suspend/ }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Suspend Northfield?" }),
    ).toBeVisible();
    expect(state.decide).not.toHaveBeenCalled();
  });

  it("says why nobody can be written to", async () => {
    officers.chapters = [president("chapter-2", "Northfield", "open")];
    const pane = await openedAt("chapter-2");
    expect(pane.getByText("No one to email")).toBeVisible();
    expect(pane.getByText("Not matched yet")).toBeVisible();
    expect(pane.getByText("President")).toBeVisible();
    expect(pane.queryByRole("link", { name: "Email officers" })).toBeNull();
  });

  it("says a suspended one is, and offers no officers of it", async () => {
    officers.enabled = [];
    const pane = await openedAt("chapter-3");
    expect(pane.getByText("Suspended")).toBeVisible();
    expect(pane.queryByText("Officers")).toBeNull();
    expect(pane.queryByRole("link", { name: "Email officers" })).toBeNull();
  });

  it("answers a request there: who asked, Accept, and Decline asked first", async () => {
    const pane = await openedAt("chapter-1");
    // The card says its name, so the header's room is the two answers'.
    expect(pane.getByRole("heading", { level: 1 })).toHaveClass("fr:sr-only");
    expect(pane.getByText("Asked to join")).toBeVisible();
    expect(line(pane, "Asked by")).toBe("Asked byMorgan Ellis, President");
    expect(line(pane, "School email")).toBe(
      "School emailmorgan@northfield.edu",
    );
    expect(line(pane, "Asked")).toBe("AskedDecember 23");
    expect(state.semester).not.toHaveBeenCalled();
    expect(state.recruitment).not.toHaveBeenCalled();

    await userEvent.click(
      pane.getByRole("button", { name: "Decline: Sigma Tau" }),
    );
    expect(state.decide).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Decline Sigma Tau?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Decline" }),
    );
    expect(state.decide).toHaveBeenCalledWith({
      linkId: "link-1",
      status: "declined",
    });
    // Nothing of it is left to look at.
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Sigma Tau" })).toBeNull(),
    );
    expect(shown().address).toBe("/chapters");
  });

  it("leaves a chapter opened since where it is", async () => {
    let done = () => {};
    state.decide.mockReturnValueOnce(
      new Promise((resolve) => (done = () => resolve({}))),
    );
    const pane = await openedAt("chapter-1");
    await userEvent.click(
      pane.getByRole("button", { name: "Decline: Sigma Tau" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Decline" }),
    );
    await userEvent.click(screen.getByRole("link", { name: "Northfield" }));
    await act(async () => done());
    expect(screen.getByRole("region", { name: "Northfield" })).toBeVisible();
  });

  it("accepts a request there", async () => {
    const pane = await openedAt("chapter-1");
    await userEvent.click(
      pane.getByRole("button", { name: "Accept: Sigma Tau" }),
    );
    expect(state.decide).toHaveBeenCalledWith({
      linkId: "link-1",
      status: "accepted",
    });
  });

  it("says when an invited one was, and asks before cancelling", async () => {
    const pane = await openedAt("chapter-4");
    expect(line(pane, "Invite sent")).toBe("Invite sentDecember 23");
    await userEvent.click(
      pane.getByRole("button", { name: "Cancel invite: Omega Pi" }),
    );
    expect(
      await screen.findByRole("dialog", {
        name: "Cancel the invite to Omega Pi?",
      }),
    ).toBeVisible();
  });

  it("says one it doesn't have isn't in the council, once read again", async () => {
    draw("/chapters?chapter=chapter-99");
    expect(
      await screen.findByText("This chapter isn't in your council."),
    ).toBeVisible();
    expect(state.refetch).toHaveBeenCalled();
  });

  it("shows only what the viewer may read, and reads nothing else", async () => {
    state.permissions = ["members:view", "council:recruitment_view"];
    const pane = await openedAt("chapter-2");
    expect(line(pane, "Picked by")).toBe("Picked by14 candidates");
    expect(pane.queryByText("Council events")).toBeNull();
    expect(pane.queryByRole("button", { name: /More for/ })).toBeNull();
    expect(state.semester).not.toHaveBeenCalled();
    expect(officers.enabled).not.toContain(true);
  });

  it("never tells a delegate who is waiting", async () => {
    state.permissions = ["members:view", "council:recruitment_view"];
    draw("/chapters?chapter=chapter-1");
    expect(
      await screen.findByText("This chapter isn't in your council."),
    ).toBeVisible();
    expect(screen.queryByText("Sigma Tau")).toBeNull();
  });

  it("says what didn't load in its place, and keeps the rest", async () => {
    state.semester.mockReturnValue({ error: { status: 503 } });
    officers.failed = true;
    const pane = await openedAt("chapter-2");
    expect(pane.getByText("Couldn't load this semester")).toBeVisible();
    expect(pane.getByText("Couldn't load the officers")).toBeVisible();
    expect(line(pane, "Picked by")).toBe("Picked by14 candidates");
  });

  it("opens an event of its semester in the same pane, with an arrow back to it", async () => {
    draw();
    await userEvent.click(screen.getByRole("link", { name: "Northfield" }));
    await userEvent.click(await screen.findByText("Scholarship dinner"));
    const event = screen.getByRole("heading", {
      name: councilEventWebHref("e2"),
    });
    expect(spotOf(event)).toBe("side");
    expect(spotOf(list())).toBe("middle");
    await press(/^Back to/);
    expect(
      spotOf(await screen.findByRole("region", { name: "Northfield" })),
    ).toBe("side");
  });

  it("takes the page in a narrow window, with the way back", async () => {
    await openedAt("chapter-2", "narrow");
    expect(spotOf(list())).toBeNull();
    await press("Back to Chapters");
    expect(spotOf(list())).toBe("middle");
    expect(screen.queryByRole("region", { name: "Northfield" })).toBeNull();
  });
});
