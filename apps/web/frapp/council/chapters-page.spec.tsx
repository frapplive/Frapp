import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render as renderBare,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES, nothingMatchesLine } from "@repo/validation";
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
  push: vi.fn(),
  chaptersEnabled: [] as (boolean | undefined)[],
  /** What the council invited by email (#9071), and who it can. */
  invites: vi.fn<() => unknown>(),
  directory: [] as unknown[],
  directoryRead: vi.fn<() => unknown>(),
  post: vi.fn(),
  remove: vi.fn(),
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
    useCouncilChapters: (options?: { enabled?: boolean }) => {
      state.chaptersEnabled.push(options?.enabled);
      return { ...state.chapters, refetch: state.refetch };
    },
    useCouncil: () => ({ data: state.council }),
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

// The page's presses run through `useCouncilChapterSteps`, which reads the
// mutations from their own module.
vi.mock("@repo/hooks/use-council-chapters", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/use-council-chapters")
  >()),
  useDecideCouncilChapter: () => ({ mutateAsync: state.decide }),
  useInviteChapter: () => ({ mutateAsync: state.invite, isPending: false }),
  useCouncilInviteCandidates: () => ({
    data: state.candidates,
    isPending: false,
    isError: false,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push }),
}));

vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: state.permissions,
      enabledModules: {},
      kind: state.kind,
    },
  }),
}));

// The Directory's invite has its own spec; here it says whether it's open.
vi.mock("../directory/invite-dialog", () => ({
  InviteDialog: ({ open }: { open: boolean }) =>
    open ? <p>inviting delegates</p> : null,
}));

const { ChaptersPage } = await import("./chapters-page");
const { FrappClientProvider } = await import("@repo/hooks");

/** The invites sent by email run on the real hooks, over a stand-in client. */
const client = {
  GET: async (path: string) =>
    path.endsWith("/candidates") ? state.directoryRead() : state.invites(),
  POST: state.post,
  DELETE: state.remove,
};
const render = (page: ReactNode) => {
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderBare(page, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <FrappClientProvider client={client as never} chapterId="council-1">
        <QueryClientProvider client={queries}>{children}</QueryClientProvider>
      </FrappClientProvider>
    ),
  });
};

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

beforeEach(() => {
  vi.clearAllMocks();
  officers.chapters = OFFICERS;
  officers.enabled = [];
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
    render(<ChaptersPage />);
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

  it("says who asked and when on a request, and when on an invite (#8916)", () => {
    render(<ChaptersPage />);
    const waiting = section(/Waiting on you/);
    expect(waiting).toHaveTextContent(
      "Morgan Ellis, President · morgan@northfield.edu",
    );
    expect(waiting).toHaveTextContent(/Asked December 23/);
    const invited = section(/^Invited$/);
    expect(invited).toHaveTextContent(/Invited December 23/);
    expect(invited).not.toHaveTextContent("Morgan Ellis");
  });

  it("says a pending council's invites haven't gone out (#8756)", () => {
    state.council = {
      ...state.council,
      review: { status: "waiting", decided_at: null, notify_email: null },
    } as typeof state.council;
    render(<ChaptersPage />);
    expect(
      within(section(/^Waiting to go out$/)).getByText("Omega Pi"),
    ).toBeTruthy();
    expect(screen.queryByText(/Invited December 23/)).toBeNull();
  });

  it("leads each chapter with its own letters on a neutral tile, else its initials (#6071)", () => {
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
    render(<ChaptersPage />);
    const members = section(/Member chapters/);
    const letters = within(members).getByText("ΣΧ");
    expect(within(members).queryByText("SC")).toBeNull();
    expect(within(members).getByText("NO")).toBeTruthy();
    // Another chapter's mark, never in the council's colour.
    const { className } = letters.parentElement!;
    expect(className).toContain("ui-chapter-mark-frame--tone-neutral");
    expect(className).not.toContain("--tone-accent");
  });

  it('opens a member\'s steps on a right click too, as its "..." does (#8570)', async () => {
    render(<ChaptersPage />);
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
    render(<ChaptersPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Accept: Sigma Tau" }),
    );
    expect(state.decide).toHaveBeenCalledWith({
      linkId: "link-1",
      status: "accepted",
    });
  });

  it("asks before declining a request, from a quiet button, not a one-item menu", async () => {
    const user = userEvent.setup();
    render(<ChaptersPage />);
    expect(
      screen.queryByRole("button", { name: "More for Sigma Tau" }),
    ).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Decline: Sigma Tau" }),
    );
    expect(state.decide).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Decline Sigma Tau?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Decline" }));
    expect(state.decide).toHaveBeenCalledWith({
      linkId: "link-1",
      status: "declined",
    });
  });

  it("asks before removing a member chapter", async () => {
    const user = userEvent.setup();
    render(<ChaptersPage />);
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
    render(<ChaptersPage />);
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
    render(<ChaptersPage />);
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
    render(<ChaptersPage />);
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
    render(<ChaptersPage />);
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
    render(<ChaptersPage />);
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
      render(<ChaptersPage />);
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
      render(<ChaptersPage />);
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
      render(<ChaptersPage />);
      await userEvent.click(
        await screen.findByRole("button", { name: "Invite: Delta Phi" }),
      );
      expect(state.invite).toHaveBeenCalledWith("chapter-7");
    });

    it("says the invites that couldn't be read, beside the ones that were", async () => {
      state.invites.mockReturnValue({ error: { status: 503 } });
      render(<ChaptersPage />);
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
      render(<ChaptersPage />);
      expect(state.invites).not.toHaveBeenCalled();
    });
  });

  it("opens Invite delegates and Council settings from its menu", async () => {
    const user = userEvent.setup();
    render(<ChaptersPage />);
    await user.click(screen.getByRole("button", { name: "More for Chapters" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /Invite delegates/ }),
    );
    expect(screen.getByText("inviting delegates")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "More for Chapters" }));
    await user.click(
      await screen.findByRole("menuitem", { name: /Council settings/ }),
    );
    expect(state.push).toHaveBeenCalledWith("/settings/chapter");
  });

  it("shows a delegate the member chapters alone, with nothing to do", () => {
    state.permissions = ["members:view"];
    render(<ChaptersPage />);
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
    render(<ChaptersPage />);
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
    const { rerender } = render(<ChaptersPage />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");

    state.chapters = {
      data: undefined,
      isPending: false,
      isError: true,
      isFetching: false,
      error: { status: 503 },
    };
    rerender(<ChaptersPage />);
    expect(screen.getByText("Couldn't load your chapters")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("never reads a council route in a chapter's space", () => {
    state.kind = "chapter";
    render(<ChaptersPage />);
    expect(state.chaptersEnabled.every((enabled) => enabled === false)).toBe(
      true,
    );
    expect(
      screen.queryByRole("button", { name: "Invite a chapter" }),
    ).toBeNull();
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
    render(<ChaptersPage />);
    expect(officers.enabled).not.toContain(true);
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
  });

  it("is not there for a delegate, or before Frapp approves the council", () => {
    state.council = { ...approved, review: { status: "waiting" } };
    const { unmount } = render(<ChaptersPage />);
    expect(screen.queryByRole("tab", { name: "Officers" })).toBeNull();
    unmount();
    state.council = approved;
    state.permissions = ["members:view"];
    render(<ChaptersPage />);
    expect(screen.queryByRole("tab", { name: "Officers" })).toBeNull();
    expect(officers.enabled).not.toContain(true);
  });
});
