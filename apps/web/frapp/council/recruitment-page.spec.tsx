import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COUNCIL_RECRUITMENT_WORDS as WORDS } from "@repo/hooks/council-recruitment";
import { plateOf } from "@repo/theme/paper";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { recordAt } from "../shell/opens-as";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";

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
  listOptions: [] as { term: string | null; enabled?: boolean }[],
  pairsEnabled: [] as (boolean | undefined)[],
  tableWidth: null as number | null,
  downloaded: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock("../ui/element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: state.tableWidth }),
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

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("./form-page", () => ({
  CouncilFormPage: () => (
    <Pane>
      <PaneHeader title="The form" />
    </Pane>
  ),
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
const { CouncilRecruitmentRecord } = await import("./recruitment-record");

const PLACE = "/recruitment";
const draw = (at = "", form?: "narrow") =>
  inShell({
    at: `${PLACE}${at && "?"}${at}`,
    form,
    draw: ({ address }) =>
      recordAt(address) ? (
        <CouncilRecruitmentRecord />
      ) : (
        <CouncilRecruitmentPage />
      ),
  });
/** The list's own header, and the pane of the record open over it. */
const list = () => screen.getByRole("heading", { name: "Recruitment" });
const record = (name: string) => screen.getByRole("region", { name });
const back = () =>
  userEvent.click(screen.getByRole("button", { name: /^Back to/ }));

const DAY = 24 * 60 * 60 * 1000;
// Read once: people made a millisecond apart would sort by it.
const NOW = Date.now();
const from = (days: number) => new Date(NOW + days * DAY).toISOString();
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
  mark_text: null as string | null,
  color: "#1e3a8a",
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
  state.tableWidth = null;
  state.model = "open_bidding";
  state.list = { data: LIST, error: null, isError: false, isFetching: false };
  state.pairs = [];
  state.pairsFailed = false;
  state.known = [];
  state.listOptions = [];
  state.pairsEnabled = [];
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
  it("lists everyone with the chapters they picked, or the one they joined", () => {
    draw();
    const owen = screen.getByText("Owen Example").closest("tr")!;
    expect(within(owen).getByText("Delta Rho, Lambda Mu")).toBeInTheDocument();
    expect(within(owen).queryByRole("img", { name: "Joined" })).toBeNull();
    const sam = screen.getByText("Sam Example").closest("tr")!;
    expect(within(sam).getByText("Delta Rho")).toBeInTheDocument();
    expect(within(sam).getByLabelText("Joined")).toBeInTheDocument();
    // The form that brought them in is on their own page.
    expect(
      screen.queryByRole("columnheader", { name: /Form/ }),
    ).not.toBeInTheDocument();
  });

  it("puts the season and its numbers on a card, over both views", async () => {
    draw();
    const said = () => document.body.textContent;
    expect(screen.getByText("Spring 2027")).toBeInTheDocument();
    expect(screen.getByText(/^Opened /)).toBeInTheDocument();
    expect(screen.getByText(/^Ends /)).toBeInTheDocument();
    for (const word of ["signed up", "this week", "bids out", "joined"])
      expect(screen.getByText(word)).toBeInTheDocument();
    await userEvent.click(screen.getByText("Chapters"));
    expect(said()).toContain("signed up");
  });

  it("is on Chapters by its address, which Back takes off", async () => {
    draw("season=Fall 2026");
    const on = () => screen.getByRole("tab", { selected: true }).textContent;
    expect(on()).toBe("Candidates");
    await userEvent.click(screen.getByText("Chapters"));
    expect(shown().address).toBe("/recruitment?season=Fall+2026&view=chapters");
    expect(on()).toBe("Chapters");
    await goBack();
    expect(shown().address).toBe("/recruitment?season=Fall+2026");
    expect(on()).toBe("Candidates");
  });

  it("opens on Chapters from a link, and keeps it under a chapter", async () => {
    draw("view=chapters");
    await userEvent.click(screen.getByText("Delta Rho"));
    expect(shown().over?.address).toBe("/recruitment?view=chapters");
  });

  it("draws a chapter that left the council as a former one, in no color", () => {
    state.list.data = {
      ...LIST,
      candidates: [person("owen", "Owen", { chapter_ids: ["gone"] })],
    };
    draw("candidate=owen");
    const tile = within(
      screen.getByRole("region", { name: "Owen Example" }),
    ).getByText("Former chapter").parentElement!;
    expect(tile.querySelector("[style]")).toBeNull();
  });

  it("says how many more chapters than its marks someone picked", () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      chapter(`c${i}`, `Chapter ${i}`),
    );
    state.list.data = {
      ...LIST,
      chapters: many,
      candidates: [
        person("owen", "Owen", { chapter_ids: many.map((c) => c.chapter_id) }),
      ],
    };
    draw();
    const owen = screen.getByText("Owen Example").closest("tr")!;
    expect(within(owen).getByText("+26")).toBeInTheDocument();
    expect(within(owen).getByText(/^Chapter 0, .*Chapter 29$/)).toBeVisible();
  });

  it("draws a council of one chapter", async () => {
    state.list.data = {
      ...LIST,
      chapters: [chapter("dr", "Delta Rho", 1)],
      candidates: [person("sam", "Sam")],
    };
    draw();
    expect(screen.getByText("Sam Example")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Chapters"));
    expect(screen.getByRole("row", { name: /Delta Rho/ })).toBeInTheDocument();
  });

  it("holds the card and the list's places while it loads", () => {
    state.list.data = undefined;
    draw();
    expect(
      screen.getByRole("status", { name: "Loading candidates" }),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/signed up/);
  });

  it("asks for nothing, and says why, without the permission", () => {
    state.permissions = ["members:view"];
    draw();
    expect(
      screen.getByText("Your role can't open Recruitment"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Owen Example")).not.toBeInTheDocument();
    expect(state.listOptions.every((one) => one.enabled === false)).toBe(true);
  });

  it("says so for a council that runs no recruitment", () => {
    state.model = "none";
    draw();
    expect(
      screen.getByText("This council doesn't run recruitment"),
    ).toBeInTheDocument();
  });

  it("only shows someone who may view the list, not the season's controls", async () => {
    state.permissions = ["council:recruitment_view"];
    state.pairs = [PAIR];
    draw();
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
    draw();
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
    draw();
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
    draw();
    expect(screen.getByText("No season yet")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /New season/ }));
    expect(screen.getByText("making a season")).toBeInTheDocument();
  });

  it("shows who joined where, and Download, once the season has ended", async () => {
    state.list.data = { ...LIST, season: LAST };
    draw();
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
    draw();
    await userEvent.click(screen.getByText("Chapters"));
    const cells = within(screen.getByRole("row", { name: /Omega Chi/ }))
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(cells.slice(1)).toEqual(["2", "", "Invited"]);
  });

  it("doesn't say 'yet' of a season that is over", () => {
    state.list.data = { ...LIST, season: LAST, candidates: [] };
    draw();
    expect(screen.getByText("Nobody signed up")).toBeInTheDocument();
  });

  it("opens a candidate at the side, and their chapter in the same pane", async () => {
    draw();
    await userEvent.click(screen.getByText("Owen Example"));
    expect(spotOf(record("Owen Example"))).toBe("side");
    expect(spotOf(list())).toBe("middle");
    await userEvent.click(
      within(record("Owen Example")).getByRole("link", { name: "Lambda Mu" }),
    );
    expect(spotOf(record("Lambda Mu"))).toBe("side");
    expect(screen.queryByRole("region", { name: "Owen Example" })).toBeNull();
    await back();
    await waitFor(() => expect(spotOf(record("Owen Example"))).toBe("side"));
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    await waitFor(() =>
      expect(shown()).toMatchObject({ address: PLACE, over: null }),
    );
  });

  it("opens a chapter's candidate in the same pane, with an arrow back to it", async () => {
    draw();
    await userEvent.click(screen.getByText("Chapters"));
    await userEvent.click(screen.getByText("Delta Rho"));
    await userEvent.click(within(record("Delta Rho")).getByText("Sam Example"));
    expect(spotOf(record("Sam Example"))).toBe("side");
    await back();
    await waitFor(() => expect(spotOf(record("Delta Rho"))).toBe("side"));
    expect(spotOf(list())).toBe("middle");
  });

  it("opens the sign-up form in the middle, and goes back to the list", async () => {
    draw();
    await userEvent.click(screen.getByRole("button", { name: /Share form/ }));
    const form = screen.getByRole("heading", { name: "The form" });
    expect(spotOf(form)).toBe("middle");
    await back();
    await waitFor(() =>
      expect(shown()).toMatchObject({ address: PLACE, over: null }),
    );
  });

  it("reads the season its address names, and keeps it on what opens", async () => {
    state.list.data = { ...LIST, season: LAST };
    draw("season=Fall 2026");
    expect(state.listOptions.every((one) => one.term === "Fall 2026")).toBe(
      true,
    );
    await userEvent.click(screen.getByText("Owen Example"));
    expect(shown().address).toBe(
      "/recruitment?season=Fall+2026&candidate=owen",
    );
  });

  it("names the season on a record while its card gives way to it", () => {
    state.list.data = { ...LIST, season: LAST };
    draw("season=Fall 2026&candidate=owen");
    const owen = within(record("Owen Example"));
    expect(owen.getByText("Season").parentElement).toHaveTextContent(
      "Fall 2026",
    );
    // Not in the header, where it would leave "Candidate" no room.
    expect(owen.getByText("Candidate").textContent).toBe("Candidate");
    expect(screen.queryByText("this week")).toBeNull();
  });

  it("leaves a name the room its columns took on a narrow screen", async () => {
    state.tableWidth = 270;
    const narrow = draw();
    const heads = () =>
      screen.getAllByRole("columnheader").map((one) => one.textContent);
    expect(heads()).toEqual([WORDS.name]);
    narrow.unmount();
    state.tableWidth = null;
    const wide = draw();
    await userEvent.click(screen.getByText(WORDS.chapters));
    wide.unmount();
    state.tableWidth = 270;
    draw("view=chapters");
    expect(heads()).toEqual([WORDS.chapter]);
    const row = screen.getByText("Delta Rho").closest("tr")!;
    expect(row).toHaveTextContent("2 interested · 0 bids out · ");
  });

  it("draws a chapter's season on that chapter's color", () => {
    draw("chapter=dr");
    const name = within(
      screen.getByRole("region", { name: "Delta Rho" }),
    ).getByRole("heading", { name: "Delta Rho" });
    expect(name.closest("[style]")).toHaveStyle({
      backgroundColor: plateOf(LIST.chapters[0]!.color).stub,
    });
  });

  it("leaves whoever was open behind when the season changes", async () => {
    draw("candidate=owen");
    await pickSeason(/Fall 2026/);
    expect(shown()).toMatchObject({
      address: "/recruitment?season=Fall+2026",
      over: null,
    });
  });

  it("goes back to the season its address names again", async () => {
    draw();
    await userEvent.click(screen.getByText("Owen Example"));
    await pickSeason(/Fall 2026/);
    await waitFor(() =>
      expect(state.listOptions.at(-1)!.term).toBe("Fall 2026"),
    );
    await goBack();
    expect(shown().address).toBe(PLACE);
    expect(state.listOptions.at(-1)!.term).toBeNull();
  });

  it("still offers the other seasons when one won't load", async () => {
    state.known = [SEASON, LAST];
    state.list = {
      data: undefined,
      error: { statusCode: 500, message: "x" },
      isError: true,
      isFetching: false,
    };
    draw("season=Fall 2026");
    await pickSeason(/Spring 2027/);
    expect(shown().address).toBe("/recruitment?season=Spring+2027");
  });

  it("says when it couldn't look for people listed twice", async () => {
    state.pairsFailed = true;
    draw();
    expect(
      screen.getByText("Couldn't check for double sign-ups"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.retryPairs).toHaveBeenCalled();
  });

  it("says who a candidate is, what they picked and joined, and how to reach them", () => {
    draw("candidate=sam");
    const pane = within(screen.getByRole("region", { name: "Sam Example" }));
    expect(pane.getByText("Class of 2030")).toBeInTheDocument();
    expect(pane.getByText("Signed up yesterday · Joined")).toBeInTheDocument();
    expect(pane.getByRole("heading", { name: /^Picked/ })).toBeInTheDocument();
    expect(pane.getByRole("heading", { name: /^Joined/ })).toBeInTheDocument();
    expect(pane.getByText("Delta Rho's form")).toBeInTheDocument();
    expect(pane.getByRole("link", { name: "Email" })).toHaveAttribute(
      "href",
      "mailto:sam@example.edu",
    );
    expect(
      pane.getByRole("button", { name: "Copy email" }),
    ).toBeInTheDocument();
  });

  it("says so of a candidate with no picks and no form", () => {
    state.list.data = {
      ...LIST,
      candidates: [person("owen", "Owen", { chapter_ids: [], forms: [] })],
    };
    draw("candidate=owen");
    const pane = within(screen.getByRole("region", { name: "Owen Example" }));
    expect(pane.getByText("No chapters picked")).toBeInTheDocument();
    expect(pane.getByText("No form")).toBeInTheDocument();
    expect(pane.queryByRole("heading", { name: /^Joined/ })).toBeNull();
  });

  it("shows the legal name of someone who goes by another", () => {
    state.list.data = {
      ...LIST,
      candidates: [person("will", "William", { preferred_name: "Will" })],
    };
    draw("candidate=will");
    expect(screen.getAllByText("Will Example").length).toBeGreaterThan(0);
    expect(screen.getByText("Legal name")).toBeInTheDocument();
    expect(screen.getByText("William Example")).toBeInTheDocument();
  });

  it("keeps the name on a record that takes a narrow window", () => {
    draw("candidate=owen", "narrow");
    // The header is the way back there, so the body says whose record it is.
    expect(
      screen
        .getAllByText("Owen Example")
        .some((one) => !one.className.includes("sr-only")),
    ).toBe(true);
    expect(spotOf(screen.getByText("Sam Example"))).toBeNull();
  });

  it("offers a phone number only to those who run recruitment", () => {
    const { unmount } = draw("candidate=owen");
    expect(
      screen.getByRole("button", { name: /phone number/ }),
    ).toBeInTheDocument();
    unmount();
    state.permissions = ["council:recruitment_view"];
    draw();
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
    draw();
    expect(screen.getByText("Recruitment didn't load")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /retry|again/i }));
    expect(state.refetch).toHaveBeenCalled();
  });
});
