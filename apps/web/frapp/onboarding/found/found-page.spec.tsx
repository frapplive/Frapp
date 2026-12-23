import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  accentSwatchGroups,
  FrappClientProvider,
  houseKey,
  type ChapterDirectoryResult,
} from "@repo/hooks";
import {
  FOUNDING_HOUSE_REREAD_MS,
  choiceByHand,
  choiceFromDirectoryRow,
  heldFoundingChoice,
  holdFoundingChoice,
} from "@repo/hooks/founding";
import { fakeStartFunnel } from "@repo/hooks/test-start-funnel";
import { FOUND_WORDS } from "@repo/validation";

/**
 * Founding a chapter on web (Cutover 4.4, #6562; `M-Found`, `mf1` to
 * `mf4`): the colour of the chapter picked on Find your chapter (#8311),
 * the house opening, Bring them in, and the rooms lighting.
 */
const OPENED_AFTER = "2099-01-01T00:00:00.000Z";

const row = (over: Record<string, unknown> = {}) =>
  ({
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
  }) as ChapterDirectoryResult;

const state = vi.hoisted(() => ({
  userId: "u1" as string | null,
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
  back: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({
    replace: state.replace,
    push: state.replace,
    back: state.back,
  }),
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
  useCurrentUser: () => ({ data: { display_name: "Marcus Hale" } }),
  useOnboardChapter: () => ({ mutateAsync: state.onboard }),
  useUploadChapterLogo: () => ({ mutateAsync: state.upload }),
  useChannels: (options?: { enabled?: boolean }) =>
    options?.enabled === false
      ? { data: undefined, isSuccess: false, isError: false }
      : { data: state.channels, isSuccess: true, isError: false },
  useChapterAccent: () => null,
  useFrappClient: () => ({}),
  useFounderChapterLink: (enabled: boolean) => {
    state.linkEnabled.push(enabled);
    return state.link && enabled
      ? { token: state.link.token, state: "ready" }
      : { token: null, state: "waiting" };
  },
}));
// The chapter being set up, at a pace a page's spec can pass through: its
// own clock is `founding-setup.spec.tsx`'s.
vi.mock("@repo/hooks/founding-setup", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@repo/hooks/founding-setup")>();
  return {
    ...actual,
    useFoundingSetup: (
      facts: Parameters<typeof actual.useFoundingSetup>[0],
      onDone: () => void,
    ) =>
      actual.useFoundingSetup(facts, onDone, {
        between: 1,
        hold: 1,
        longest: actual.FOUNDING_SETUP_PACE.longest,
      }),
  };
});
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
  holdFoundingChoice(null);
  state.userId = "u1";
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

/** As Find your chapter leaves it: a directory row's Start. */
async function toColour() {
  holdFoundingChoice(choiceFromDirectoryRow(row(), null));
  render(<FoundPage />);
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

/** How many entries the tab's history says it has. */
function historyOf(length: number) {
  return vi.spyOn(window.history, "length", "get").mockReturnValue(length);
}

describe("Where it starts", () => {
  it("opened with no chapter picked, goes to Find your chapter and draws nothing", () => {
    const { container } = render(<FoundPage />);
    expect(state.replace).toHaveBeenCalledWith("/join");
    expect(container).toBeEmptyDOMElement();
    expect(state.onboard).not.toHaveBeenCalled();
  });

  it("starts at the colour step of the chapter picked on Find, with no search of its own", async () => {
    await toColour();
    expect(
      screen.getByRole("heading", {
        name: FOUND_WORDS.colourTitle("Northfield"),
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("opens a chapter added by hand, with no directory row", async () => {
    holdFoundingChoice(
      choiceByHand({
        org: "Sigma Nu",
        chapter: "Beta Rho",
        school: "Lakeview College",
        archetype: "ifc",
      }),
    );
    render(<FoundPage />);
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Beta Rho") }),
    );
    await waitFor(() => expect(state.onboard).toHaveBeenCalledTimes(1));
    const body = state.onboard.mock.calls[0]![0] as Record<string, unknown>;
    expect(body).toMatchObject({
      name: "Sigma Nu",
      university: "Lakeview College",
      org_archetype: "ifc",
    });
    expect(body).not.toHaveProperty("directory_id");
  });

  it("Back from the colour step leaves for the Find it was pushed from", async () => {
    const history = historyOf(3);
    await toColour();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.back }),
    );
    expect(state.back).toHaveBeenCalledTimes(1);
    expect(state.replace).not.toHaveBeenCalled();
    // Find still has the chapter, for a row picked over it.
    expect(heldFoundingChoice()).not.toBeNull();
    history.mockRestore();
  });

  it("Back from the colour step goes to /join when nothing is behind it", async () => {
    const history = historyOf(1);
    await toColour();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.back }),
    );
    expect(state.back).not.toHaveBeenCalled();
    expect(state.replace).toHaveBeenCalledWith("/join");
    history.mockRestore();
  });

});

describe("While the chapter is made", () => {
  it("shows the chapter being set up, with nothing to press, then the open house", async () => {
    let made: (value: { id: string }) => void = () => undefined;
    state.onboard.mockImplementationOnce(
      () => new Promise((resolve) => (made = resolve)),
    );
    await toColour();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Northfield") }),
    );
    const page = screen.getByRole("main", {
      name: FOUND_WORDS.settingUp("Northfield"),
    });
    expect(
      within(page).getByRole("heading", { name: "Northfield" }),
    ).toBeInTheDocument();
    expect(within(page).getByText("State University")).toBeInTheDocument();
    // The colour step is gone at the press, so there is no way back to hold.
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    // The founder alone, still being made President.
    // Each row's words and state, without its face's letters.
    const rows = () =>
      within(page)
        .getAllByRole("listitem")
        .map((item) => {
          const face = item.querySelector('[role="img"]')?.textContent ?? "";
          return (item.textContent ?? "").slice(face.length);
        });
    expect(rows()).toEqual([
      `Marcus Hale${FOUND_WORDS.founderTitle}${FOUND_WORDS.setupState.doing}`,
    ]);
    expect(state.linkEnabled).not.toContain(true);
    state.house = founderHouse();
    made({ id: "c1" });
    await waitFor(() =>
      expect(rows()).toEqual([
        `Marcus Hale${FOUND_WORDS.founderTitle}${FOUND_WORDS.setupState.done}`,
        `announcements${FOUND_WORDS.setupState.done}`,
        `brothers${FOUND_WORDS.setupState.done}`,
        `in-house${FOUND_WORDS.setupState.done}`,
        `${FOUND_WORDS.moreChannels(1)}${FOUND_WORDS.setupState.done}`,
        `${FOUND_WORDS.inviteLink}${FOUND_WORDS.setupState.done}`,
      ]),
    );
    await screen.findByRole("heading", {
      name: FOUND_WORDS.openTitle("Northfield"),
    });
  });

  it("keeps the picked colour on the mark while the chapter becomes the active one", async () => {
    let made: (value: { id: string }) => void = () => undefined;
    state.onboard.mockImplementationOnce(
      () => new Promise((resolve) => (made = resolve)),
    );
    await toColour();
    const swatches = within(
      screen.getByRole("group", { name: FOUND_WORDS.colourLabel }),
    ).getAllByRole("button");
    await userEvent.click(swatches[swatches.length - 1]!);
    const groups = accentSwatchGroups("Phi Gamma Delta");
    const picked = [...groups.organization, ...groups.more].at(-1)!.hex;
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Northfield") }),
    );
    const painted = () =>
      document
        .querySelector<HTMLElement>('[style*="--accent-primary"]')
        ?.style.getPropertyValue("--accent-primary");
    expect(painted()).toBe(picked);
    made({ id: "c1" });
    await waitFor(() =>
      expect(screen.getAllByRole("listitem").length).toBeGreaterThan(1),
    );
    expect(painted()).toBe(picked);
  });

  it("waits on a slow link with its row turning, never moving on without it", async () => {
    state.link = null;
    await toColour();
    state.house = founderHouse();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Northfield") }),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("listitem").at(-1)).toHaveTextContent(
        `${FOUND_WORDS.inviteLink}${FOUND_WORDS.setupState.doing}`,
      ),
    );
    // Well past the hold: the page stays until the link answers.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      screen.queryByRole("heading", {
        name: FOUND_WORDS.openTitle("Northfield"),
      }),
    ).toBeNull();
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

  it("holds the choice until the chapter is made, then clears it for the next visit to Find", async () => {
    await toColour();
    expect(heldFoundingChoice()).not.toBeNull();
    state.house = founderHouse();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Northfield") }),
    );
    await screen.findByRole("heading", {
      name: FOUND_WORDS.openTitle("Northfield"),
    });
    expect(heldFoundingChoice()).toBeNull();
  });

  it("clears the choice for a chapter that was made but couldn't be switched into", async () => {
    state.select.mockResolvedValueOnce(false);
    await toColour();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Northfield") }),
    );
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/chat"));
    expect(heldFoundingChoice()).toBeNull();
  });

  it("keeps the choice to try again when the chapter doesn't open", async () => {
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
    expect(heldFoundingChoice()).not.toBeNull();
    expect(state.back).not.toHaveBeenCalled();
  });

  it("sends a row someone founded meanwhile back to Find, saying so, its choice cleared", async () => {
    const history = historyOf(3);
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
    expect(state.back).toHaveBeenCalledTimes(1);
    expect(heldFoundingChoice()).toBeNull();
    expect(state.select).not.toHaveBeenCalled();
    history.mockRestore();
  });

  it("sends that founder to /join when nothing is behind the page", async () => {
    const history = historyOf(1);
    state.onboard.mockRejectedValueOnce({ code: "chapter.already_on_frapp" });
    await toColour();
    await userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Northfield") }),
    );
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/join"));
    expect(state.back).not.toHaveBeenCalled();
    history.mockRestore();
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
  // The steps before this page (the way in, the search, Add your chapter)
  // are Find your chapter's: `find-chapter.spec.tsx`.
  const KTG = {
    org_letters: "ΚΤΓ",
    org_name: "Kappa Tau Gamma",
    chapter_designation: "Cyprus",
    university: "Cyprus-Rhodes University",
    university_short: "CRU",
  };
  const reached = (step: string) => [`start-${step}`, { outcome: "reached" }];
  const finished = (step: string) => [`start-${step}`, { outcome: "finished" }];
  const failed = (step: string, reason: string) => [
    `start-${step}`,
    { outcome: "failed", reason },
  ];

  /** As Find your chapter leaves it: a listed chapter's Start. */
  const funnelled = () => {
    holdFoundingChoice(choiceFromDirectoryRow(row(KTG), null));
    const funnel = fakeStartFunnel();
    render(
      <FrappClientProvider client={funnel.client}>
        <FoundPage />
      </FrappClientProvider>,
    );
    return funnel;
  };
  const pressOpen = () =>
    userEvent.click(
      screen.getByRole("button", { name: FOUND_WORDS.open("Cyprus") }),
    );
  const typed = /Kappa|Cyprus|Rhodes|CRU|Casey|Rusty/;

  it("follows the chapter picked on Find to an open one, and sends none of its words", async () => {
    const funnel = funnelled();
    await pressOpen();
    await screen.findByRole("heading", {
      name: FOUND_WORDS.openTitle("Cyprus"),
    });
    expect(funnel.events()).toEqual([
      reached("choose-look"),
      finished("choose-look"),
      reached("open-chapter"),
      finished("open-chapter"),
    ]);
    expect(funnel.sent()).not.toMatch(typed);
  });

  it("counts a retry as another attempt at opening, not a second look", async () => {
    state.onboard.mockRejectedValueOnce({ statusCode: 429 });
    const funnel = funnelled();
    await pressOpen();
    await vi.waitFor(() => expect(said.toast).toHaveBeenCalled());
    // Back on the colour step, which the chapter being set up had replaced.
    await pressOpen();
    await screen.findByRole("heading", {
      name: FOUND_WORDS.openTitle("Cyprus"),
    });
    expect(funnel.events()).toEqual([
      reached("choose-look"),
      finished("choose-look"),
      reached("open-chapter"),
      failed("open-chapter", "rate_limited"),
      reached("open-chapter"),
      finished("open-chapter"),
    ]);
  });

  it("counts a row founded meanwhile, and leaves for Find without a second look", async () => {
    state.onboard.mockRejectedValueOnce({
      statusCode: 409,
      code: "chapter.already_on_frapp",
    });
    const history = historyOf(3);
    const funnel = funnelled();
    await pressOpen();
    await vi.waitFor(() => expect(state.back).toHaveBeenCalledTimes(1));
    expect(funnel.events()).toEqual([
      reached("choose-look"),
      finished("choose-look"),
      reached("open-chapter"),
      failed("open-chapter", "already_on_frapp"),
    ]);
    history.mockRestore();
  });

  it("counts a chapter made but not switched into as opened", async () => {
    state.select.mockResolvedValueOnce(false);
    const funnel = funnelled();
    await pressOpen();
    await vi.waitFor(() => expect(state.select).toHaveBeenCalled());
    expect(funnel.events().at(-1)).toEqual(finished("open-chapter"));
  });

  it("sends nothing signed out", async () => {
    state.userId = null;
    const funnel = funnelled();
    await pressOpen();
    await vi.waitFor(() => expect(state.onboard).toHaveBeenCalled());
    expect(funnel.events()).toEqual([]);
  });
});
