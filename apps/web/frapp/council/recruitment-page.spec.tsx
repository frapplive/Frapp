import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** A council's Recruitment (#8788): who sees what, and what opens it. */
const state = vi.hoisted(() => ({
  chatOnly: false,
  permissions: ["*"] as string[],
  model: "open_bidding" as string,
  list: {
    data: undefined as unknown,
    error: null as unknown,
    isError: false,
    isFetching: false,
  },
  pairs: [] as unknown[],
  pairsFailed: false,
  retryPairs: vi.fn(),
  known: [] as unknown[],
  replaceAddress: vi.fn(),
  listOptions: [] as { term: string | null; enabled?: boolean }[],
  pairsEnabled: [] as (boolean | undefined)[],
  params: new URLSearchParams(),
  pushAddress: vi.fn(),
  closeAddress: vi.fn(),
  windowForm: "wide",
  downloaded: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock("@repo/hooks/use-council-recruitment", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/use-council-recruitment")
  >()),
  useCouncilMasterList: (
    term: string | null,
    options?: { enabled?: boolean },
  ) => {
    state.listOptions.push({ term, enabled: options?.enabled });
    return { ...state.list, refetch: state.refetch };
  },
  useCouncilDuplicates: (options?: { enabled?: boolean }) => {
    state.pairsEnabled.push(options?.enabled);
    return {
      data: options?.enabled && !state.pairsFailed ? state.pairs : undefined,
      isError: state.pairsFailed,
      isFetching: false,
      refetch: state.retryPairs,
    };
  },
  useCouncilKnownSeasons: () => state.known,
  useCouncilCandidatePhone: () => ({
    phone: null,
    pending: false,
    show: vi.fn(),
  }),
}));

vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => state.chatOnly,
  useReadOnlyNotice: () =>
    state.chatOnly ? { title: "Read only", meta: "The plan ended" } : null,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentChapter: () => ({
    data: { id: "council-1", name: "Interfraternity Council", kind: "council" },
  }),
}));

vi.mock("@/lib/address/address", () => ({
  pushAddress: (changes: unknown) => state.pushAddress(changes),
  replaceAddress: (changes: unknown) => state.replaceAddress(changes),
  closeAddress: (names: unknown) => state.closeAddress(names),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => state.params,
  usePathname: () => "/recruitment",
}));

vi.mock("@repo/ui/web/window-form", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/window-form")>()),
  useWholeWindowForm: () => state.windowForm,
}));
vi.mock("../shell/use-window-form", () => ({
  useWindowForm: () => state.windowForm,
}));

vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: state.permissions,
      enabledModules: {},
      kind: "council",
      recruitmentModel: state.model,
    },
  }),
}));

vi.mock("./recruitment-dialogs", () => ({
  SeasonDialog: ({ season }: { season: { term: string } | null }) => (
    <p>{season ? `editing ${season.term}` : "making a season"}</p>
  ),
  CouncilCompareDialog: () => <p>comparing</p>,
}));

const { CouncilRecruitmentPage } = await import("./recruitment-page");

const DAY = 24 * 60 * 60 * 1000;
const from = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const SEASON = {
  term: "Spring 2027",
  opens_at: from(-10),
  closes_at: from(30),
  bid_window_opens_at: null,
  bid_window_closes_at: null,
  status: "open",
};
const LAST = {
  ...SEASON,
  term: "Fall 2026",
  opens_at: from(-90),
  closes_at: from(-40),
};
const chapter = (id: string, name: string, joined = 0) => ({
  chapter_id: id,
  name,
  mark_text: null,
  invited: false,
  interested: 2,
  bids: joined,
  bids_out: 0,
  joined,
});
const person = (id: string, first: string, over = {}) => ({
  id,
  first_name: first,
  last_name: "Example",
  preferred_name: null,
  school_email: `${id}@example.edu`,
  class_year: 2030,
  email_verified: true,
  registered_at: from(-1),
  has_phone: true,
  forms: [{ chapter_id: "dr", label: null, filled_at: from(-1) }],
  chapter_ids: ["dr"],
  joined_chapter_ids: [],
  ...over,
});
const LIST = {
  season: SEASON,
  seasons: [SEASON, LAST],
  chapters: [chapter("dr", "Delta Rho", 1), chapter("lm", "Lambda Mu")],
  candidates: [
    person("owen", "Owen", {
      forms: [{ chapter_id: null, label: null, filled_at: from(-1) }],
      chapter_ids: ["dr", "lm"],
    }),
    person("sam", "Sam", { joined_chapter_ids: ["dr"] }),
  ],
};

const PAIR = { a: { id: "owen" }, b: { id: "sam" } };

beforeEach(() => {
  vi.clearAllMocks();
  state.chatOnly = false;
  sessionStorage.clear();
  state.permissions = ["*"];
  state.model = "open_bidding";
  state.list = { data: LIST, error: null, isError: false, isFetching: false };
  state.pairs = [];
  state.pairsFailed = false;
  state.known = [];
  state.listOptions = [];
  state.pairsEnabled = [];
  state.params = new URLSearchParams();
  state.windowForm = "wide";
});

const more = async () =>
  userEvent.click(screen.getAllByRole("button", { name: /more/i }).at(-1)!);

const pickSeason = async (name: RegExp) => {
  await more();
  await userEvent.click(
    await screen.findByRole("menuitem", { name: /Season/ }),
  );
  await userEvent.click(await screen.findByRole("menuitemcheckbox", { name }));
};

describe("a council's Recruitment", () => {
  it("lists everyone with the form that brought them in", () => {
    render(<CouncilRecruitmentPage />);
    const owen = screen.getByText("Owen Example").closest("tr")!;
    expect(within(owen).getByText("Council")).toBeInTheDocument();
    const sam = screen.getByText("Sam Example").closest("tr")!;
    expect(within(sam).getAllByText("Delta Rho").length).toBeGreaterThan(0);
    expect(within(sam).queryByText("Council")).not.toBeInTheDocument();
    expect(within(sam).getByText("Joined")).toBeInTheDocument();
  });

  it("asks for nothing, and says why, without the permission", () => {
    state.permissions = ["members:view"];
    render(<CouncilRecruitmentPage />);
    expect(
      screen.getByText("Your role can't open Recruitment"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Owen Example")).not.toBeInTheDocument();
    expect(state.listOptions.every((one) => one.enabled === false)).toBe(true);
  });

  it("says so for a council that runs no recruitment", () => {
    state.model = "none";
    render(<CouncilRecruitmentPage />);
    expect(
      screen.getByText("This council doesn't run recruitment"),
    ).toBeInTheDocument();
  });

  it("only shows someone who may view the list, not the season's controls", async () => {
    state.permissions = ["council:recruitment_view"];
    state.pairs = [PAIR];
    render(<CouncilRecruitmentPage />);
    expect(state.pairsEnabled.every((one) => one === false)).toBe(true);
    expect(screen.queryByText(/signed up twice/)).not.toBeInTheDocument();
    await more();
    expect(
      await screen.findByRole("menuitem", { name: /Download list/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /Edit dates/ }),
    ).not.toBeInTheDocument();
  });

  it("is read only while the council isn't paying", async () => {
    state.chatOnly = true;
    state.pairs = [PAIR];
    render(<CouncilRecruitmentPage />);
    expect(screen.getByText("Read only")).toBeInTheDocument();
    expect(screen.queryByText(/signed up twice/)).not.toBeInTheDocument();
    await more();
    expect(
      await screen.findByRole("menuitem", { name: /Download list/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /Edit dates/ }),
    ).not.toBeInTheDocument();
  });

  it("puts two sign-ups of one person above the list", async () => {
    state.pairs = [PAIR, { ...PAIR, b: { id: "last-fall" } }];
    render(<CouncilRecruitmentPage />);
    expect(
      screen.getByText("1 person may have signed up twice"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(screen.getByText("comparing")).toBeInTheDocument();
  });

  it("starts with New season while there is none", async () => {
    state.list.data = {
      ...LIST,
      season: null,
      seasons: [],
      candidates: [],
    };
    render(<CouncilRecruitmentPage />);
    expect(screen.getByText("No season yet")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /New season/ }));
    expect(screen.getByText("making a season")).toBeInTheDocument();
  });

  it("shows who joined where, and Download, once the season has ended", async () => {
    state.list.data = { ...LIST, season: LAST };
    render(<CouncilRecruitmentPage />);
    expect(
      screen.getByRole("button", { name: "Download list" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Ended /)).toBeInTheDocument();
    await userEvent.click(screen.getByText("Chapters"));
    const joined = screen.getByRole("region", { name: "Delta Rho" });
    expect(within(joined).getByText("Sam Example")).toBeInTheDocument();
    expect(within(joined).queryByText("Owen Example")).not.toBeInTheDocument();
  });

  it("says a chapter that isn't on Frapp is invited, with no bids (#9071)", async () => {
    state.list.data = {
      ...LIST,
      chapters: [{ ...chapter("ci-1", "Omega Chi"), invited: true }],
    };
    render(<CouncilRecruitmentPage />);
    await userEvent.click(screen.getByText("Chapters"));
    const cells = within(screen.getByRole("row", { name: /Omega Chi/ }))
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(cells.slice(1)).toEqual(["2", "", "Invited"]);
  });

  it("doesn't say 'yet' of a season that is over", () => {
    state.list.data = { ...LIST, season: LAST, candidates: [] };
    render(<CouncilRecruitmentPage />);
    expect(screen.getByText("Nobody signed up")).toBeInTheDocument();
  });

  it("opens a candidate at their own address", async () => {
    render(<CouncilRecruitmentPage />);
    await userEvent.click(screen.getByText("Owen Example"));
    expect(state.pushAddress).toHaveBeenCalledWith({
      candidate: "owen",
      chapter: null,
      season: null,
    });
  });

  it("reads the season its address names, and keeps it on what opens", async () => {
    state.params = new URLSearchParams("season=Fall 2026");
    state.list.data = { ...LIST, season: LAST };
    render(<CouncilRecruitmentPage />);
    expect(state.listOptions.every((one) => one.term === "Fall 2026")).toBe(
      true,
    );
    await userEvent.click(screen.getByText("Owen Example"));
    expect(state.pushAddress).toHaveBeenCalledWith({
      candidate: "owen",
      chapter: null,
      season: "Fall 2026",
    });
  });

  it("leaves whoever was open behind when the season changes", async () => {
    state.params = new URLSearchParams("candidate=owen");
    render(<CouncilRecruitmentPage />);
    await pickSeason(/Fall 2026/);
    expect(state.replaceAddress).toHaveBeenCalledWith({
      season: "Fall 2026",
      candidate: null,
      chapter: null,
    });
  });

  it("still offers the other seasons when one won't load", async () => {
    state.params = new URLSearchParams("season=Fall 2026");
    state.known = [SEASON, LAST];
    state.list = {
      data: undefined,
      error: { statusCode: 500, message: "x" },
      isError: true,
      isFetching: false,
    };
    render(<CouncilRecruitmentPage />);
    await pickSeason(/Spring 2027/);
    expect(state.replaceAddress).toHaveBeenCalledWith(
      expect.objectContaining({ season: "Spring 2027" }),
    );
  });

  it("says when it couldn't look for people listed twice", async () => {
    state.pairsFailed = true;
    render(<CouncilRecruitmentPage />);
    expect(
      screen.getByText("Couldn't check for double sign-ups"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.retryPairs).toHaveBeenCalled();
  });

  it("shows the legal name of someone who goes by another", () => {
    state.params = new URLSearchParams("candidate=will");
    state.list.data = {
      ...LIST,
      candidates: [person("will", "William", { preferred_name: "Will" })],
    };
    render(<CouncilRecruitmentPage />);
    expect(screen.getAllByText("Will Example").length).toBeGreaterThan(0);
    expect(screen.getByText("Legal name")).toBeInTheDocument();
    expect(screen.getByText("William Example")).toBeInTheDocument();
  });

  it("keeps the name on a record that takes a narrow window", () => {
    state.windowForm = "narrow";
    state.params = new URLSearchParams("candidate=owen");
    render(<CouncilRecruitmentPage />);
    // The header is the way back there, so the body says whose record it is.
    expect(
      screen
        .getAllByText("Owen Example")
        .some((one) => !one.className.includes("sr-only")),
    ).toBe(true);
    expect(screen.queryByText("Sam Example")).not.toBeInTheDocument();
  });

  it("offers a phone number only to those who run recruitment", () => {
    state.params = new URLSearchParams("candidate=owen");
    const { unmount } = render(<CouncilRecruitmentPage />);
    expect(
      screen.getByRole("button", { name: /phone number/ }),
    ).toBeInTheDocument();
    unmount();
    state.permissions = ["council:recruitment_view"];
    render(<CouncilRecruitmentPage />);
    expect(
      screen.queryByRole("button", { name: /phone number/ }),
    ).not.toBeInTheDocument();
  });

  it("says a load that failed, with a way to try again", async () => {
    state.list = {
      data: undefined,
      error: { statusCode: 500, message: "x" },
      isError: true,
      isFetching: false,
    };
    render(<CouncilRecruitmentPage />);
    expect(screen.getByText("Recruitment didn't load")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /retry|again/i }));
    expect(state.refetch).toHaveBeenCalled();
  });
});
