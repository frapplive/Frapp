import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accentSwatchGroups, FrappClientProvider, houseKey } from "@repo/hooks";
import { FOUNDING_HOUSE_REREAD_MS } from "@repo/hooks/founding";
import { fakeStartFunnel } from "@repo/hooks/test-start-funnel";
import { FOUND_WORDS } from "@repo/validation";

/**
 * Founding a chapter on web (Cutover 4.4, #6562; `M-Found`, `mf1` to
 * `mf4`): Find your chapter, its colour, the house opening, Bring them in,
 * and the rooms lighting.
 */
const OPENED_AFTER = "2099-01-01T00:00:00.000Z";

const row = (over: Record<string, unknown> = {}) => ({
  id: "dir-1",
  org_letters: "ΦΓΔ",
  org_name: "Phi Gamma Delta",
  archetype: "ifc",
  chapter_designation: "Northfield",
  university: "State University",
  university_short: "State",
  founded_year: 1990,
  default_colors: null,
  website: null,
  on_frapp: false,
  ...over,
});

const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  searchError: false,
  // One object until the next failure, as react-query keeps it.
  searchFailure: Object.assign(new Error("down"), { statusCode: 503 }),
  userId: "u1" as string | null,
  // No answer yet, or an earlier query's answer kept while this one's is out.
  searchPending: false,
  searchStale: false,
  refetch: vi.fn(),
  onboard: vi.fn<(body: unknown) => Promise<{ id: string }>>(async () => ({
    id: "c1",
  })),
  select: vi.fn<(id: string) => Promise<boolean>>(async () => true),
  upload: vi.fn(async () => undefined),
  house: undefined as unknown,
  channels: [] as unknown[],
  link: null as { token: string } | null,
  linkEnabled: [] as boolean[],
  houseQueries: [] as { refetchInterval?: unknown; enabled?: boolean }[],
  realtime: vi.fn(),
  replace: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ replace: state.replace, push: state.replace }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQuery: (options: {
    queryKey: readonly unknown[];
    enabled?: boolean;
    refetchInterval?: unknown;
  }) => {
    if (options.queryKey[0] === "house") state.houseQueries.push(options);
    return options.queryKey[0] === "house" && options.enabled
      ? { data: state.house }
      : { data: undefined };
  },
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useDebouncedValue: (value: string) => value,
  useChapterDirectorySearch: () => ({
    data: state.searchError || state.searchPending ? undefined : state.rows,
    isError: state.searchError,
    isPending: state.searchPending,
    isFetching: state.searchPending || state.searchStale,
    isPlaceholderData: state.searchStale,
    error: state.searchError ? state.searchFailure : null,
    refetch: state.refetch,
  }),
  useCurrentUser: () => ({ data: { display_name: "Marcus Hale" } }),
  useOnboardChapter: () => ({ mutateAsync: state.onboard }),
  useUploadChapterLogo: () => ({ mutateAsync: state.upload }),
  useChannels: () => ({ data: state.channels }),
  useChapterAccent: () => null,
  useFrappClient: () => ({}),
  useFounderChapterLink: (enabled: boolean) => {
    state.linkEnabled.push(enabled);
    return state.link && enabled
      ? { token: state.link.token, state: "ready" }
      : { token: null, state: "waiting" };
  },
}));
vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("@/lib/auth/use-auth-user-id", () => ({
  useAuthUserId: () => state.userId,
}));
vi.mock("@/lib/downscale-image", () => ({
  downscaleImage: async (image: unknown) => image,
}));
vi.mock("@/lib/realtime/use-realtime-table", () => ({
  useRealtimeTable: state.realtime,
}));

const { FoundPage } = await import("./found-page");

const founderHouse = (extra: unknown[] = []) => ({
  classes: [{ id: "s25", name: "Spring 2025" }],
  members: [
    {
      id: "m1",
      user_id: "u1",
      display_name: "Marcus Hale",
      avatar_url: null,
      pledge_class_id: "s25",
      joined_at: "2026-01-01T00:00:00.000Z",
    },
    ...extra,
  ],
  viewer_member_id: "m1",
  invited_pending: 0,
});

beforeEach(() => {
  vi.clearAllMocks();
  state.rows = [row()];
  state.searchError = false;
  state.userId = "u1";
  state.searchPending = false;
  state.searchStale = false;
  state.house = undefined;
  state.channels = [
    { id: "ch-ann", name: "announcements", type: "PUBLIC", is_read_only: true },
    { id: "ch-b", name: "brothers", type: "PUBLIC", is_read_only: false },
    { id: "ch-h", name: "in-house", type: "PUBLIC", is_read_only: false },
    { id: "ch-x", name: "exec", type: "PRIVATE", is_read_only: false },
    { id: "dm", name: "dm", type: "DM", is_read_only: false },
  ];
  state.link = { token: "tok-1" };
  state.linkEnabled = [];
  state.houseQueries = [];
  state.onboard.mockImplementation(async () => ({ id: "c1" }));
});
afterEach(cleanup);

async function search(text = "North") {
  await userEvent.type(
    screen.getByRole("searchbox", { name: FOUND_WORDS.findLabel }),
    text,
  );
}

async function toColour() {
  render(<FoundPage />);
  await search();
  await userEvent.click(
    screen.getByRole("button", { name: /Phi Gamma Delta · Northfield/ }),
  );
}

async function toOpen() {
  await toColour();
  state.house = founderHouse();
  await userEvent.click(
    screen.getByRole("button", { name: FOUND_WORDS.open("Northfield") }),
  );
  await screen.findByRole("heading", {
    name: FOUND_WORDS.openTitle("Northfield"),
  });
}

describe("Find your chapter", () => {
  it("speaks in gold over the empty house and lists the directory's rows", async () => {
    render(<FoundPage />);
    expect(
      screen.getByRole("heading", { name: FOUND_WORDS.findTitle }),
    ).toBeInTheDocument();
    expect(document.querySelector('[data-house-state="empty"]')).not.toBeNull();
    await search();
    expect(
      screen.getByText(FOUND_WORDS.rowLine("State University", false)),
    ).toBeInTheDocument();
  });

  it("leads a row already on Frapp to joining, never to founding", async () => {
    state.rows = [row({ on_frapp: true })];
    render(<FoundPage />);
    await search();
    expect(
      screen.getByText(FOUND_WORDS.rowLine("State University", true)),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /Phi Gamma Delta · Northfield/ }),
    );
    expect(
      screen.getByRole("heading", {
        name: FOUND_WORDS.onFrappTitle("Phi Gamma Delta · Northfield"),
      }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.pasteLink }),
    );
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.backToSearch }),
    );
    expect(
      screen.getByRole("heading", { name: FOUND_WORDS.findTitle }),
    ).toBeInTheDocument();
    expect(state.onboard).not.toHaveBeenCalled();
  });

  it("draws row-shaped bars before the first answer, never a line that grows into the list (#3436)", async () => {
    state.searchPending = true;
    render(<FoundPage />);
    await search();
    const loading = screen.getByRole("status", { name: FOUND_WORDS.searching });
    expect(loading).toHaveAttribute("aria-busy", "true");
    expect(loading.querySelectorAll('[role="listitem"]')).toHaveLength(2);
    expect(
      screen.queryByRole("list", { name: FOUND_WORDS.findTitle }),
    ).toBeNull();
  });

  it("keeps the last answer on screen, dimmed, while the next one loads (#3436)", async () => {
    state.searchStale = true;
    render(<FoundPage />);
    await search();
    const list = screen.getByRole("list", { name: FOUND_WORDS.findTitle });
    expect(list).toHaveAttribute("aria-busy", "true");
    expect(list.className).toContain("fr:opacity-in-flight");
    expect(
      screen.getByRole("button", { name: /Phi Gamma Delta · Northfield/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: FOUND_WORDS.searching }),
    ).toBeNull();
  });

  it("states nothing found for a query only once it is answered, not from an earlier empty answer", async () => {
    state.rows = [];
    state.searchStale = true;
    const { rerender } = render(<FoundPage />);
    await search("Zeta");
    const line = screen.getByText(FOUND_WORDS.nothingFound("Zeta"));
    expect(line).toHaveAttribute("aria-hidden", "true");
    expect(line.className).toContain("fr:invisible");

    state.searchStale = false;
    rerender(<FoundPage />);
    const answered = screen.getByText(FOUND_WORDS.nothingFound("Zeta"));
    expect(answered).not.toHaveAttribute("aria-hidden");
    expect(answered.className).not.toContain("fr:invisible");
  });

  it("drops the dim once the answer is this query's", async () => {
    render(<FoundPage />);
    await search();
    const list = screen.getByRole("list", { name: FOUND_WORDS.findTitle });
    expect(list).toHaveAttribute("aria-busy", "false");
    expect(list.className).not.toContain("fr:opacity-in-flight");
  });

  it("says when the search fails, with a retry", async () => {
    state.searchError = true;
    render(<FoundPage />);
    await search();
    expect(screen.getByText(FOUND_WORDS.searchFailed)).toBeInTheDocument();
  });

  it("describes a chapter that isn't listed by hand, then lands on its colour", async () => {
    render(<FoundPage />);
    await search("Tau");
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.notListed }),
    );
    const next = screen.getByRole("button", { name: FOUND_WORDS.next });
    expect(next).toBeDisabled();
    const org = screen.getByRole("textbox", { name: FOUND_WORDS.orgLabel });
    expect(org).toHaveValue("Tau");
    await userEvent.clear(org);
    await userEvent.type(org, "Sigma Nu");
    await userEvent.type(
      screen.getByRole("textbox", { name: FOUND_WORDS.chapterLabel }),
      "Beta Rho",
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: FOUND_WORDS.schoolLabel }),
      "Lakeview College",
    );
    await userEvent.click(next);
    expect(
      screen.getByRole("heading", {
        name: FOUND_WORDS.colourTitle("Beta Rho"),
      }),
    ).toBeInTheDocument();
  });
});

describe("The colour", () => {
  it("repaints the chapter's mark the moment a colour is tapped", async () => {
    await toColour();
    const swatches = within(
      screen.getByRole("group", { name: FOUND_WORDS.colourLabel }),
    ).getAllByRole("button");
    const pick = swatches[swatches.length - 1]!;
    await userEvent.click(pick);
    expect(pick).toHaveAttribute("aria-pressed", "true");
    const painted = document.querySelector<HTMLElement>(
      '[style*="--accent-primary"]',
    );
    const groups = accentSwatchGroups("Phi Gamma Delta");
    const offered = [...groups.organization, ...groups.more];
    expect(painted?.style.getPropertyValue("--accent-primary")).toBe(
      offered[offered.length - 1]!.hex,
    );
  });

  it("opens the chapter, switches into it, then shows the house open", async () => {
    await toOpen();
    expect(state.onboard).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Phi Gamma Delta",
        university: "State University",
        directory_id: "dir-1",
        accept_terms_privacy: true,
      }),
    );
    expect(state.select).toHaveBeenCalledWith("c1");
    expect(
      screen.getByText(FOUND_WORDS.openLine("Spring 2025")),
    ).toBeInTheDocument();
    expect(screen.getByText("# announcements")).toBeInTheDocument();
    expect(screen.getByText(FOUND_WORDS.moreChannels(1))).toBeInTheDocument();
  });

  it("stays on the colour with the reason when the chapter doesn't open", async () => {
    state.onboard.mockRejectedValueOnce({ message: "boom" });
    await toColour();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Northfield") }),
    );
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error", line: expect.any(String) }),
      ),
    );
    expect(
      screen.getByRole("heading", {
        name: FOUND_WORDS.colourTitle("Northfield"),
      }),
    ).toBeInTheDocument();
    expect(state.select).not.toHaveBeenCalled();
  });

  it("sends the founder back to Find when the row opened meanwhile", async () => {
    state.onboard.mockRejectedValueOnce({ code: "chapter.already_on_frapp" });
    await toColour();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Northfield") }),
    );
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: FOUND_WORDS.alreadyOnFrapp,
        }),
      ),
    );
    expect(
      screen.getByRole("heading", { name: FOUND_WORDS.findTitle }),
    ).toBeInTheDocument();
  });
});

describe("Bring them in, and the rooms lighting", () => {
  it("shares the link with the message already written, then watches the house", async () => {
    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "share", {
      value: share,
      configurable: true,
    });
    await toOpen();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.bringThemIn }),
    );
    const sheet = screen.getByRole("dialog", { name: FOUND_WORDS.shareTitle });
    expect(
      within(sheet).getByText(
        FOUND_WORDS.previewTitle("Marcus Hale", "Northfield"),
      ),
    ).toBeInTheDocument();
    // The link's own house, with a window waiting for whoever opens it.
    expect(
      within(sheet).getByRole("img", {
        name: "The chapter's house: 1 of 2 are home",
      }),
    ).toBeInTheDocument();
    expect(within(sheet).getByRole("textbox")).toHaveValue(FOUND_WORDS.message);
    await userEvent.click(
      within(sheet).getByRole("button", { name: FOUND_WORDS.share }),
    );
    expect(share).toHaveBeenCalledWith({
      text: `${FOUND_WORDS.message} ${window.location.origin}/join?token=tok-1`,
    });
    expect(
      await screen.findByRole("heading", { name: FOUND_WORDS.movingTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(FOUND_WORDS.waitingLine)).toBeInTheDocument();
    // The house's change ping re-reads the house, and a re-read every
    // FOUNDING_HOUSE_REREAD_MS heals a ping that never came.
    expect(state.realtime).toHaveBeenLastCalledWith(
      expect.objectContaining({
        table: "members",
        scopeId: "c1",
        enabled: true,
        invalidate: [houseKey("c1")],
      }),
    );
    expect(state.houseQueries.at(-1)).toMatchObject({
      enabled: true,
      refetchInterval: FOUNDING_HOUSE_REREAD_MS,
    });
    Reflect.deleteProperty(navigator, "share");
  });

  it("names a brother as his room lights, and rings it", async () => {
    await toOpen();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.bringThemIn }),
    );
    await userEvent.keyboard("{Escape}");
    await screen.findByRole("heading", { name: FOUND_WORDS.movingTitle });
    state.house = founderHouse([
      {
        id: "m2",
        user_id: "u2",
        display_name: "Chris Okafor",
        avatar_url: null,
        pledge_class_id: "s25",
        joined_at: OPENED_AFTER,
      },
    ]);
    // A re-render, as the ping's re-read would cause.
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.shareAgain }),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.getByText(FOUND_WORDS.movedIn("Chris Okafor")),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText(FOUND_WORDS.movingLine(2))).toBeInTheDocument();
    expect(
      document.querySelector('[data-house-state="newFaces"]'),
    ).not.toBeNull();
  });

  it("asks for the founder's link only once the chapter is open", async () => {
    await toOpen();
    expect(state.linkEnabled[0]).toBe(false);
    expect(state.linkEnabled.at(-1)).toBe(true);
  });

  it("lands Later in the chapter's Announcements", async () => {
    await toOpen();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.later }),
    );
    expect(state.replace).toHaveBeenCalledWith("/chat?channel=ch-ann");
  });
});

describe("the start funnel (#8874)", () => {
  const KTG = {
    org_letters: "ΚΤΓ",
    org_name: "Kappa Tau Gamma",
    chapter_designation: "Cyprus",
    university: "Cyprus-Rhodes University",
    university_short: "CRU",
  };
  const ROW = /Kappa Tau Gamma · Cyprus/;
  const reached = (step: string) => [`start-${step}`, { outcome: "reached" }];
  const finished = (step: string) => [`start-${step}`, { outcome: "finished" }];
  const failed = (step: string, reason: string) => [
    `start-${step}`,
    { outcome: "failed", reason },
  ];
  const picked = (how: string) => [
    "start-find-chapter",
    { outcome: "finished", how },
  ];

  const funnelled = () => {
    const funnel = fakeStartFunnel();
    const page = () => (
      <FrappClientProvider client={funnel.client}>
        <FoundPage />
      </FrappClientProvider>
    );
    const { rerender } = render(page());
    return { ...funnel, rerender: () => rerender(page()) };
  };
  const pickRow = async () => {
    await search("Cyprus");
    await userEvent.click(screen.getByRole("button", { name: ROW }));
  };
  const pressOpen = () =>
    userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Cyprus") }),
    );
  const typed = /Kappa|Cyprus|Rhodes|CRU|Casey|Rusty/;

  beforeEach(() => {
    state.rows = [row(KTG)];
  });

  it("follows a listed chapter to an open one, and sends none of its words", async () => {
    const funnel = funnelled();
    await pickRow();
    await pressOpen();
    await screen.findByRole("heading", {
      name: FOUND_WORDS.openTitle("Cyprus"),
    });
    expect(funnel.events()).toEqual([
      reached("find-chapter"),
      picked("directory"),
      reached("choose-look"),
      finished("choose-look"),
      reached("open-chapter"),
      finished("open-chapter"),
    ]);
    expect(funnel.sent()).not.toMatch(typed);
  });

  it("counts a chapter typed in by hand as its own step", async () => {
    const funnel = funnelled();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.notListed }),
    );
    for (const [label, words] of [
      [FOUND_WORDS.orgLabel, "Kappa Tau Gamma"],
      [FOUND_WORDS.chapterLabel, "Rusty"],
      [FOUND_WORDS.schoolLabel, "Cyprus-Rhodes University"],
    ] as const) {
      await userEvent.type(screen.getByRole("textbox", { name: label }), words);
    }
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.next }),
    );
    expect(funnel.events()).toEqual([
      reached("find-chapter"),
      picked("by-hand"),
      reached("describe-chapter"),
      finished("describe-chapter"),
      reached("choose-look"),
    ]);
    expect(funnel.sent()).not.toMatch(typed);
  });

  it("counts a chapter already on Frapp as a stop, and the link pasted from there as a way in", async () => {
    state.rows = [row({ ...KTG, on_frapp: true })];
    const funnel = funnelled();
    await pickRow();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.pasteLink }),
    );
    await userEvent.type(
      screen.getByRole("textbox"),
      "https://app.frapp.live/join?token=rusty123{Enter}",
    );
    expect(funnel.events()).toEqual([
      reached("find-chapter"),
      failed("find-chapter", "already_on_frapp"),
      ["start-choose-way-in", { outcome: "finished", way: "paste-link" }],
    ]);
    expect(funnel.sent()).not.toMatch(/rusty/i);
  });

  it("counts a search that fails once, not once a render", async () => {
    state.searchError = true;
    const funnel = funnelled();
    await search("Cyprus");
    funnel.rerender();
    expect(funnel.events()).toEqual([
      reached("find-chapter"),
      failed("find-chapter", "server"),
    ]);
    expect(funnel.sent()).not.toMatch(typed);
  });

  it("counts a retry as another attempt at opening, not a second look", async () => {
    state.onboard.mockRejectedValueOnce({ statusCode: 429 });
    const funnel = funnelled();
    await pickRow();
    await pressOpen();
    await vi.waitFor(() => expect(said.toast).toHaveBeenCalled());
    await pressOpen();
    await screen.findByRole("heading", {
      name: FOUND_WORDS.openTitle("Cyprus"),
    });
    expect(funnel.events().slice(3)).toEqual([
      finished("choose-look"),
      reached("open-chapter"),
      failed("open-chapter", "rate_limited"),
      reached("open-chapter"),
      finished("open-chapter"),
    ]);
  });

  it("counts a row founded meanwhile, and Find as reached again", async () => {
    state.onboard.mockRejectedValueOnce({
      statusCode: 409,
      code: "chapter.already_on_frapp",
    });
    const funnel = funnelled();
    await pickRow();
    await pressOpen();
    await screen.findByRole("heading", { name: FOUND_WORDS.findTitle });
    expect(funnel.events().slice(-2)).toEqual([
      failed("open-chapter", "already_on_frapp"),
      reached("find-chapter"),
    ]);
  });

  it("counts a chapter made but not switched into as opened", async () => {
    state.select.mockResolvedValueOnce(false);
    const funnel = funnelled();
    await pickRow();
    await pressOpen();
    await vi.waitFor(() => expect(state.select).toHaveBeenCalled());
    expect(funnel.events().at(-1)).toEqual(finished("open-chapter"));
  });

  it("sends nothing signed out", async () => {
    state.userId = null;
    const funnel = funnelled();
    await pickRow();
    await pressOpen();
    expect(funnel.events()).toEqual([]);
  });
});
