import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { FrappClientProvider } from "@repo/hooks";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { serviceEntriesFixture } from "@repo/hooks/profile-records-fixtures";
import { PROFILE_RECORDS_WORDS } from "@repo/hooks/profile-records";
import { Toaster } from "@repo/ui/web/toast";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { boxCode } from "../shell/box-views";
import { LOG_HOURS_PATH } from "../shell/pages";
import { Link } from "@repo/ui/web/page-move";
import { ProfilePage } from "./profile-page";

/**
 * Your Profile's Points and Hours tabs (#6454, 3D6, #7438; R9bRecord,
 * R9bHours, R15Profile): a number only where its module is on, every line
 * behind the points, service entries as symbols, a not-approved entry
 * opened to who said no and their words, Log hours greyed until proof when
 * the chapter asks, and Withdraw asked first. The Study list is
 * `study-list.spec.tsx`'s.
 */

const MAYA_ID = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({
  modules: new Set<string>(["points", "hours"]),
  permissions: [] as string[],
  workflows: undefined as { key: string; enabled: boolean }[] | undefined,
  entries: [] as Record<string, unknown>[],
  /** Study sessions behind you, and the coming ones a host marks. */
  sessions: [] as Record<string, unknown>[],
  coming: [] as Record<string, unknown>[],
  standingComing: false,
  numbersRetry: undefined as (() => void) | undefined,
  create: vi.fn(),
  requestUpload: vi.fn(),
  put: vi.fn(),
  remove: vi.fn(),
  proofUrl: vi.fn(),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
/** Whether the open chapter is chat only (#8877). */
const plan = vi.hoisted(() => ({ chatOnly: false }));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => plan.chatOnly,
  useReadOnlyNotice: () =>
    plan.chatOnly
      ? { title: "Read only", meta: "Northfield's plan ended October 31" }
      : null,
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("../directory/use-chapter-directory", () => ({
  useChapterDirectory: () => ({
    viewerId: MAYA_ID,
    classWord: "Pledge class",
    classNameOf: () => null,
    can: { invite: false, giveRole: false, seesPhoneReach: false },
    roles: [],
    givableRoles: [],
    heldRolesOf: () => [],
  }),
}));
vi.mock("../chat/chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: (key: string) => state.modules.has(key),
  }),
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("../resources/file-view", () => ({
  PdfFile: ({ url }: { url: string }) => <p>PDF at {url}</p>,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  ...(await import("@repo/hooks/profile-records-fixtures")).profileRecordsMocks(
    state,
    () => MAYA_ID,
  ),
  useCurrentUser: () => ({
    data: {
      id: MAYA_ID,
      display_name: "Maya Kim",
      first_name: "Maya",
      last_name: "Kim",
    },
    isError: false,
  }),
  putSignedUpload: state.put,
}));
// What the shared `useLogHoursForm` reads, mocked where each one lives.
vi.mock("@repo/hooks/use-org-config", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOrgConfig: () => ({
    data: state.workflows ? { workflows: state.workflows } : undefined,
  }),
}));
vi.mock("@repo/hooks/use-service-entries", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCreateServiceEntry: () => ({ mutateAsync: state.create }),
  useRequestServiceProofUploadUrl: () => ({ mutateAsync: state.requestUpload }),
  useGetServiceProofUrl: () => ({
    mutateAsync: state.proofUrl,
    isPending: false,
  }),
}));
// Your study sessions and timer (#8758), whose own spec is `study-list.spec.tsx`.
vi.mock("@repo/hooks/use-study-hours", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyStudyHours: () => ({
    data: { can_start: true, running: null, sessions: state.sessions },
    isError: false,
  }),
  useNextStudySessions: () => ({ sessions: state.coming, coming: false }),
  useRefreshStudyHours: () => vi.fn(),
  useStartStudyTimer: () => ({ mutate: vi.fn(), isPending: false }),
  useStopStudyTimer: () => ({ mutate: vi.fn(), isPending: false }),
  useRemoveStudySession: () => ({ mutate: vi.fn(), isPending: false }),
}));
// About's own reads (Pick your roles, More details) aren't this spec's:
// `profile-page.spec.tsx` covers them.
vi.mock("@repo/hooks/use-self-assignable-roles", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePickableRoles: () => ({ roles: [], heldKnown: true }),
}));
vi.mock("@repo/hooks/use-nickname", () => ({
  useOwnNicknameRow: () => ({ shown: false, value: null, pending: false }),
}));
vi.mock("@repo/hooks/own-custom-fields", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOwnCustomFields: () => ({ data: [] }),
  useUpdateOwnCustomFields: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePermissionList: () => state.permissions,
}));

const Providers = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <FrappClientProvider client={{} as never}>{children}</FrappClientProvider>
  </QueryClientProvider>
);

/** Your Profile at the side, with a stand-in for every other page. */
function open(
  at = "/profile",
  over = <p>The page</p>,
  form: "wide" | "narrow" = "wide",
) {
  return inShell({
    at,
    form,
    wrapper: Providers,
    draw: ({ address }) =>
      address.startsWith("/profile") ? (
        <ProfilePage />
      ) : address.startsWith("/members") || address === "/chat" ? (
        over
      ) : (
        <p>At {address}</p>
      ),
  });
}

beforeAll(async () => {
  await boxCode("log-hours")();
});

// A date is said without its year only in that year.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  plan.chatOnly = false;
});

beforeEach(() => {
  state.modules = new Set(["points", "hours"]);
  state.permissions = ["service:log"];
  state.workflows = undefined;
  state.entries = serviceEntriesFixture();
  state.sessions = [];
  state.coming = [];
  state.standingComing = false;
  state.numbersRetry = undefined;
  state.create.mockReset().mockResolvedValue({});
  state.requestUpload.mockReset().mockResolvedValue({
    upload_url: "https://upload.test/x",
    storage_path: "proof/x.jpg",
  });
  state.put.mockReset().mockResolvedValue(undefined);
  state.remove.mockReset();
  state.proofUrl.mockReset();
  dropAllKeptDrafts();
  pointWords.current = { point: "point", points: "points" };
});

/** The three numbers under your name, by what each says aloud. */
const POINTS = /^[\d,]+ (points|merits)$/;
const HOURS = /^[\d,]+ service hours$/;
const STUDY = /^[\d.,]+ study hours this semester$/;
const figures = () =>
  screen
    .queryAllByRole("button")
    .map((button) => button.getAttribute("aria-label") ?? "")
    .filter((label) =>
      [POINTS, HOURS, STUDY].some((figure) => figure.test(label)),
    );
const onPage = (name: string) =>
  screen.queryByRole("heading", { level: 1, name }) !== null;

/** Hours' word over its list, which names the one shown. */
const VIEW_WORD = /^Service or study, /;

describe("the three numbers (Paul, 2026-12-14; #8758)", () => {
  it("show points, service and study hours where the chapter uses both, and no tabs", () => {
    open();
    expect(figures()).toEqual([
      "164 points",
      "3 service hours",
      "6.5 study hours this semester",
    ]);
    expect(screen.getByText("Study hours")).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "About" })).toBeNull();
  });

  it("open Hours on the one pressed: service hours or study hours", async () => {
    const user = userEvent.setup();
    const view = () => screen.getByRole("button", { name: VIEW_WORD });
    open();
    await user.click(screen.getByRole("button", { name: STUDY }));
    expect(onPage("Hours")).toBe(true);
    expect(view()).toHaveTextContent(/^Study$/);
    await user.click(screen.getByRole("button", { name: "Back to Profile" }));
    await user.click(await screen.findByRole("button", { name: HOURS }));
    expect(view()).toHaveTextContent(/^Service$/);
  });

  it("leave out a number whose module is off, and draw none with both off", () => {
    state.modules = new Set(["points"]);
    const { unmount } = open();
    expect(figures()).toHaveLength(1);
    expect(figures()[0]).toMatch(POINTS);
    unmount();
    state.modules = new Set(["hours"]);
    const hours = open();
    expect(figures()).toHaveLength(2);
    expect(figures()[1]).toMatch(STUDY);
    hours.unmount();
    state.modules = new Set();
    open();
    expect(figures()).toEqual([]);
  });

  it("say they didn't load, and Try again asks for every one that didn't", async () => {
    state.numbersRetry = vi.fn();
    open();
    expect(figures()).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your points and hours didn't load",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.numbersRetry).toHaveBeenCalledTimes(2);
  });
});

describe("a page from the address (3D7, #7439)", () => {
  it("opens the page `?open=` names, Hours on the view it names", () => {
    const { unmount } = open("/profile?open=points");
    expect(onPage("Points")).toBe(true);
    unmount();
    open("/profile?open=study");
    expect(onPage("Hours")).toBe(true);
    expect(screen.getByRole("button", { name: VIEW_WORD })).toHaveTextContent(
      /^Study$/,
    );
  });

  it("falls back to your Profile when the chapter turned the module off", () => {
    state.modules = new Set(["hours"]);
    open("/profile?open=points");
    expect(onPage("Profile")).toBe(true);
  });

  it("keeps each page in the Profile's own pane, with an arrow and Back to it", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: POINTS }));
    expect(
      spotOf(screen.getByRole("heading", { level: 1, name: "Points" })),
    ).toBe("side");
    expect(spotOf(screen.getByText("The page"))).toBe("middle");
    expect(shown().address).toBe("/profile?open=points");
    await user.click(screen.getByRole("button", { name: "Back to Profile" }));
    await waitFor(() => expect(onPage("Profile")).toBe(true));
    await user.click(screen.getByRole("button", { name: HOURS }));
    expect(
      spotOf(screen.getByRole("heading", { level: 1, name: "Hours" })),
    ).toBe("side");
    await goBack();
    expect(onPage("Profile")).toBe(true);
  });

  describe("opened from another page", () => {
    const links = (
      <>
        <p>The page</p>
        <Link href="/profile?open=points">Your points</Link>
        <Link href="/profile?open=service&entry=wait">Your hours</Link>
        <Link href="/profile">Your Profile</Link>
        <Link href="/members">Directory</Link>
      </>
    );
    const arrow = () => screen.queryByRole("button", { name: /^Back to/ });

    it("closes to that page, with no arrow to a Profile you weren't on", async () => {
      const user = userEvent.setup();
      open("/chat", links);
      await user.click(screen.getByRole("link", { name: "Your points" }));
      await waitFor(() => expect(onPage("Points")).toBe(true));
      expect(arrow()).toBeNull();
      await user.click(screen.getByRole("button", { name: "Close Points" }));
      await waitFor(() => expect(onPage("Points")).toBe(false));
      expect(shown()).toMatchObject({ address: "/chat", over: null });
    });

    it("has no arrow to a Profile you were on over the page before", async () => {
      const user = userEvent.setup();
      open("/chat", links);
      await user.click(screen.getByRole("link", { name: "Your Profile" }));
      await user.click(screen.getByRole("link", { name: "Directory" }));
      await user.click(screen.getByRole("link", { name: "Your points" }));
      await waitFor(() => expect(onPage("Points")).toBe(true));
      expect(shown()).toMatchObject({ over: { address: "/members" } });
      expect(arrow()).toBeNull();
    });

    it("has the arrow to that page in a window with one pane", async () => {
      const user = userEvent.setup();
      open("/chat", links, "narrow");
      await user.click(screen.getByRole("link", { name: "Your hours" }));
      await user.click(await screen.findByRole("button", { name: /^Back to/ }));
      await waitFor(() =>
        expect(shown()).toMatchObject({ address: "/chat", over: null }),
      );
    });

    it("leaves for that page once an entry is withdrawn", async () => {
      const user = userEvent.setup();
      state.remove.mockImplementation((_id, { onSuccess }) => onSuccess());
      open("/chat", links);
      await user.click(screen.getByRole("link", { name: "Your hours" }));
      await user.click(await screen.findByRole("button", { name: /More for/ }));
      await user.click(screen.getByRole("menuitem", { name: "Withdraw" }));
      await user.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Withdraw",
        }),
      );
      await waitFor(() =>
        expect(shown()).toMatchObject({ address: "/chat", over: null }),
      );
    });
  });

  it("opens Log hours over your hours from a link, once", async () => {
    open(LOG_HOURS_PATH);
    expect(
      await screen.findByRole("dialog", { name: "Log service hours" }),
    ).toBeTruthy();
    expect(shown().address).toBe("/profile?open=service");
  });

  it("opens Log hours over whatever page asks for it, whose address stays", async () => {
    open("/chat", <Link href={LOG_HOURS_PATH}>Log some hours</Link>);
    await userEvent.click(screen.getByRole("link", { name: "Log some hours" }));
    expect(
      await screen.findByRole("dialog", { name: "Log service hours" }),
    ).toBeTruthy();
    expect(shown()).toMatchObject({ address: "/chat", over: null });
  });

  it("opens no Log hours for a member who can't log", async () => {
    state.permissions = [];
    open(LOG_HOURS_PATH);
    await act(async () => {});
    expect(onPage("Hours")).toBe(true);
    expect(
      screen.queryByRole("dialog", { name: "Log service hours" }),
    ).toBeNull();
  });

  it("draws nothing under Hours' two numbers until they are here, so nothing moves", () => {
    state.standingComing = true;
    open("/profile?open=service");
    expect(
      screen.getByRole("status", { name: "Loading your hours" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: VIEW_WORD })).toBeNull();
  });

  it("draws no Points until your place is known, so its card doesn't change", () => {
    state.standingComing = true;
    open("/profile?open=points");
    expect(
      screen.getByRole("status", { name: "Loading your points" }),
    ).toBeTruthy();
    expect(screen.queryByRole("list", { name: "History" })).toBeNull();
  });
});

describe("Points", () => {
  it("draws the total this semester, the place, and every line behind it", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: POINTS }));
    expect(
      screen.getByRole("group", {
        name: "164 points this semester, ranked 3 of 23",
      }),
    ).toBeTruthy();
    const history = screen.getByRole("list", { name: "History" });
    const rows = within(history).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText("Chapter meeting")).toBeTruthy();
    expect(within(rows[0]!).getByText("Attendance")).toBeTruthy();
    expect(within(rows[0]!).getByText("29")).toBeTruthy();
    expect(within(rows[0]!).getByText("+10")).toBeTruthy();
    expect(
      within(rows[0]!).getByRole("link", {
        name: "Chapter meeting, Attendance · Sunday, November 29, plus 10 points",
      }),
    ).toBeTruthy();
    expect(within(rows[1]!).getByText("-5")).toBeTruthy();
  });

  it("opens what a line was for in the Profile's pane, with an arrow back to your points", async () => {
    const user = userEvent.setup();
    open("/profile?open=points");
    await user.click(screen.getByRole("link", { name: /^Chapter meeting, / }));
    expect(spotOf(screen.getByText("At /events?event=ev-1"))).toBe("side");
    expect(shown().from?.address).toBe("/profile?open=points");
    await goBack();
    expect(onPage("Points")).toBe(true);
    // A fine has nothing to open, and is no link.
    expect(
      screen.queryByRole("link", { name: /^Missed house cleanup/ }),
    ).toBeNull();
  });

  it("opens the service a line was for only while the chapter has hours on", async () => {
    const line = /^Food bank shift, /;
    const { unmount } = open("/profile?open=points");
    await userEvent.click(screen.getByRole("link", { name: line }));
    expect(shown().address).toBe("/profile?open=points&entry=ok");
    unmount();
    state.modules = new Set(["points"]);
    open("/profile?open=points");
    expect(screen.getByText("Food bank shift")).toBeTruthy();
    expect(screen.queryByRole("link", { name: line })).toBeNull();
  });
});

describe("the chapter's word for points (#7551)", () => {
  it("names the number, the page and the total in it", async () => {
    pointWords.current = { point: "merit", points: "merits" };
    const user = userEvent.setup();
    open();
    expect(figures()[0]).toMatch(/ merits$/);
    await user.click(screen.getByRole("button", { name: POINTS }));
    expect(onPage("Merits")).toBe(true);
    expect(screen.getByText("164")).toBeTruthy();
    expect(screen.getByText("merits")).toBeTruthy();
    expect(screen.queryByText("points")).toBeNull();
  });
});

describe("Hours", () => {
  it("draws its two numbers and says where each entry stands", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    expect(
      screen.getByRole("group", { name: "3 of 5 service hours this semester" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("group", { name: "6.5 study hours this semester" }),
    ).toBeTruthy();
    expect(screen.getByText("1 hour waiting for approval")).toBeTruthy();
    const list = screen.getByRole("list", { name: "Service" });
    expect(
      within(list)
        .getAllByRole("link")
        .map((row) => row.getAttribute("aria-label")),
    ).toEqual([
      "Campus cleanup, Sunday, November 22, 1 hour, Waiting for approval",
      "Food bank shift, Saturday, November 14, 2 hours, Approved",
      "Tabling for the toy drive, Sunday, November 1, 1 hour, Not approved",
    ]);
  });

  it("a not-approved entry opens to who said no and their words, with View and Log it again", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    await user.click(
      screen.getByRole("link", { name: /^Tabling for the toy drive, / }),
    );
    expect(
      screen.getByRole("heading", { name: "Tabling for the toy drive" }),
    ).toBeTruthy();
    expect(screen.getByText("Luke Anders")).toBeTruthy();
    expect(
      screen.getByText("The toy drive table was a chapter event."),
    ).toBeTruthy();
    expect(
      spotOf(screen.getByRole("heading", { level: 1, name: "Service entry" })),
    ).toBe("side");
    await user.click(screen.getByRole("button", { name: "Log it again" }));
    expect(
      screen.getByRole("dialog", { name: "Log service hours" }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText("What you did") as HTMLInputElement).value,
    ).toBe("Tabling for the toy drive");
  });

  it("shows an entry's proof large over the page, and closes back to the entry", async () => {
    const user = userEvent.setup();
    state.proofUrl.mockResolvedValue({ url: "https://files.test/2.jpg" });
    open("/profile?open=service&entry=no");
    await user.click(screen.getByRole("button", { name: "View proof" }));
    expect(state.proofUrl).toHaveBeenCalledWith("no");
    const viewer = await screen.findByRole("dialog", {
      name: "Tabling for the toy drive",
    });
    expect(viewer.querySelector("img")).toHaveAttribute(
      "src",
      "https://files.test/2.jpg",
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(shown().address).toBe("/profile?open=service&entry=no");
  });

  it("shows a PDF proof the same way", async () => {
    state.entries = [
      { ...serviceEntriesFixture()[0], id: "pdf", proof_path: "p/3.pdf" },
    ];
    state.proofUrl.mockResolvedValue({ url: "https://files.test/3.pdf" });
    open("/profile?open=service&entry=pdf");
    await userEvent.click(screen.getByRole("button", { name: "View proof" }));
    expect(
      within(
        await screen.findByRole("dialog", { name: "Campus cleanup" }),
      ).getByText("PDF at https://files.test/3.pdf"),
    ).toBeTruthy();
  });

  it.each([
    ["a coming study session", "coming"],
    ["a past one a host marked", "sessions"],
  ] as const)(
    "opens %s in the Profile's pane, with an arrow back to your hours",
    async (_which, list) => {
      const session = {
        coming: {
          id: "ev-9",
          when: "Tomorrow · 8:00 PM",
          place: "Room 204",
          day: { date: "31", month: "Dec" },
          color: "coral",
        },
        sessions: {
          kind: "hosted",
          id: "s-1",
          event_id: "ev-9",
          name: "Study session",
          location: "Main library",
          starts_at: new Date(2026, 11, 29, 20).toISOString(),
          ends_at: new Date(2026, 11, 29, 21).toISOString(),
          minutes: 60,
          marked_by_name: "Luke Anders",
          removable: false,
        },
      };
      state[list] = [session[list]];
      open("/profile?open=study");
      await userEvent.click(screen.getByRole("link"));
      expect(spotOf(screen.getByText("At /events?event=ev-9"))).toBe("side");
      expect(spotOf(screen.getByText("The page"))).toBe("middle");
      expect(shown().from?.address).toBe("/profile?open=study");
      await goBack();
      expect(onPage("Hours")).toBe(true);
    },
  );

  it("goes back from an entry to your hours by its arrow", async () => {
    const user = userEvent.setup();
    open("/profile?open=service");
    await user.click(screen.getByRole("link", { name: /^Campus cleanup, / }));
    expect(shown().address).toBe("/profile?open=service&entry=wait");
    await user.click(screen.getByRole("button", { name: "Back to Hours" }));
    await waitFor(() => expect(shown().address).toBe("/profile?open=service"));
  });

  it("Withdraw on a waiting entry is last, red, and asked first", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    await user.click(screen.getByRole("link", { name: /^Campus cleanup, / }));
    await user.click(screen.getByRole("button", { name: /More/ }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "View proof",
      "Withdraw",
    ]);
    expect(items[0]).not.toHaveClass("ui-menu-row-row--tone-danger");
    expect(items[1]).toHaveClass("ui-menu-row-row--tone-danger");
    await user.click(items[1]!);
    const ask = screen.getByRole("dialog", { name: "Withdraw these hours?" });
    expect(state.remove).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole("button", { name: "Withdraw" }));
    expect(state.remove).toHaveBeenCalledWith("wait", expect.anything());
  });
});

describe("who may log and withdraw", () => {
  it("shows no Log hours while the chapter is chat only (#8877)", async () => {
    plan.chatOnly = true;
    const user = userEvent.setup();
    state.permissions = ["service:log"];
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    expect(screen.queryByRole("button", { name: "Log hours" })).toBeNull();
  });

  it("a member without service:log sees no Log hours, no Log it again, and no Withdraw", async () => {
    const user = userEvent.setup();
    state.permissions = [];
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    expect(screen.queryByRole("button", { name: "Log hours" })).toBeNull();
    await user.click(
      screen.getByRole("link", { name: /^Tabling for the toy drive, / }),
    );
    expect(screen.queryByRole("button", { name: "Log it again" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Back/ }));
    await user.click(
      await screen.findByRole("link", { name: /^Campus cleanup, / }),
    );
    await user.click(screen.getByRole("button", { name: /More/ }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["View proof"]);
  });

  it("an approver without service:log may still withdraw a waiting entry", async () => {
    const user = userEvent.setup();
    state.permissions = ["service:approve"];
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    expect(screen.queryByRole("button", { name: "Log hours" })).toBeNull();
    await user.click(screen.getByRole("link", { name: /^Campus cleanup, / }));
    await user.click(screen.getByRole("button", { name: /More/ }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "View proof",
      "Withdraw",
    ]);
  });
});

describe("Log hours", () => {
  it("keeps Send greyed until proof is added when the chapter asks for it", async () => {
    const user = userEvent.setup();
    state.permissions = ["service:log", "chapter-config:view"];
    state.workflows = [{ key: "wf_hours_receipt", enabled: true }];
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    await user.click(screen.getByRole("button", { name: "Log hours" }));
    const dialog = screen.getByRole("dialog", { name: "Log service hours" });
    const send = within(dialog).getByRole("button", {
      name: "Send for approval",
    });
    expect(send.getAttribute("aria-disabled")).toBe("true");
    await user.type(within(dialog).getByLabelText("What you did"), "Food bank");
    expect(send.getAttribute("aria-disabled")).toBe("true");
    expect(within(dialog).getByText("Required")).toBeTruthy();
    await user.click(send);
    expect(state.create).not.toHaveBeenCalled();
    const file = new File(["x"], "slip.jpg", { type: "image/jpeg" });
    await user.upload(
      within(dialog).getByLabelText("Add a photo or a file"),
      file,
    );
    expect(within(dialog).getByText("slip.jpg")).toBeTruthy();
    expect(send.getAttribute("aria-disabled")).toBeNull();
    await user.click(send);
    expect(state.requestUpload).toHaveBeenCalledWith({
      filename: "slip.jpg",
      content_type: "image/jpeg",
      size_bytes: 1,
    });
    expect(state.put).toHaveBeenCalled();
    expect(state.create).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Food bank",
        duration_minutes: 60,
        proof_path: "proof/x.jpg",
      }),
    );
  });

  it("for a member, Send greys for proof once the API says the chapter asks", async () => {
    const user = userEvent.setup();
    state.create.mockRejectedValueOnce({
      status: 400,
      code: "service_entry.receipt_required",
    });
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    await user.click(screen.getByRole("button", { name: "Log hours" }));
    const dialog = screen.getByRole("dialog", { name: "Log service hours" });
    await user.type(within(dialog).getByLabelText("What you did"), "Food bank");
    const send = within(dialog).getByRole("button", {
      name: "Send for approval",
    });
    expect(send.getAttribute("aria-disabled")).toBeNull();
    await user.click(send);
    expect(state.create).toHaveBeenCalledTimes(1);
    expect(send.getAttribute("aria-disabled")).toBe("true");
    expect(within(dialog).getByText("Required")).toBeTruthy();
  });

  it("uploads the file afresh after the API refuses its proof path", async () => {
    const user = userEvent.setup();
    state.create.mockRejectedValueOnce({
      status: 400,
      code: "service_entry.proof_path_invalid",
    });
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    await user.click(screen.getByRole("button", { name: "Log hours" }));
    const dialog = screen.getByRole("dialog", { name: "Log service hours" });
    await user.type(within(dialog).getByLabelText("What you did"), "Food bank");
    await user.upload(
      within(dialog).getByLabelText("Add a photo or a file"),
      new File(["x"], "slip.jpg", { type: "image/jpeg" }),
    );
    const send = within(dialog).getByRole("button", {
      name: "Send for approval",
    });
    await user.click(send);
    expect(state.requestUpload).toHaveBeenCalledTimes(1);
    expect(state.create).toHaveBeenCalledTimes(1);
    await user.click(send);
    expect(state.requestUpload).toHaveBeenCalledTimes(2);
    expect(state.put).toHaveBeenCalledTimes(2);
    expect(state.create).toHaveBeenCalledTimes(2);
  });

  it("shows Draft restored after Escape and reopening, and Discard empties the field", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    await user.click(screen.getByRole("button", { name: "Log hours" }));
    const first = screen.getByRole("dialog", { name: "Log service hours" });
    await user.type(within(first).getByLabelText("What you did"), "Food bank");
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Log service hours" }),
    ).toBeNull();

    await user.click(screen.getByRole("button", { name: "Log hours" }));
    const reopened = screen.getByRole("dialog", { name: "Log service hours" });
    expect(within(reopened).getByText("Draft restored")).toBeInTheDocument();
    expect(within(reopened).getByLabelText("What you did")).toHaveValue(
      "Food bank",
    );
    await user.click(within(reopened).getByRole("button", { name: "Discard" }));
    expect(within(reopened).getByLabelText("What you did")).toHaveValue("");
    expect(within(reopened).queryByText("Draft restored")).toBeNull();
  });

  const start = async () => {
    const user = userEvent.setup();
    open();
    render(<Toaster />);
    await user.click(screen.getByRole("button", { name: HOURS }));
    await user.click(screen.getByRole("button", { name: "Log hours" }));
    const form = () =>
      screen.getByRole("dialog", { name: "Log service hours" });
    await user.type(within(form()).getByLabelText("What you did"), "Food bank");
    return { user, form };
  };

  it("Cancel with something typed asks first; Discard throws it away", async () => {
    const { user, form } = await start();
    await user.click(within(form()).getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(within(form()).getByLabelText("What you did")).toHaveValue(
      "Food bank",
    );
    await user.click(within(form()).getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(
      screen.queryByRole("dialog", { name: "Log service hours" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Log hours" }));
    expect(within(form()).getByLabelText("What you did")).toHaveValue("");
    expect(within(form()).queryByText("Draft restored")).toBeNull();
  });

  it("says why it didn't send, and Try again sends it", async () => {
    state.create.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { user, form } = await start();
    await user.click(
      within(form()).getByRole("button", { name: "Send for approval" }),
    );
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(state.create).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByRole("dialog", { name: "Log service hours" }),
    ).toBeNull();
  });

  it("takes a picked file off again", async () => {
    const { user, form } = await start();
    await user.upload(
      within(form()).getByLabelText("Add a photo or a file"),
      new File(["x"], "slip.jpg", { type: "image/jpeg" }),
    );
    expect(within(form()).getByText("slip.jpg")).toBeInTheDocument();
    await user.click(within(form()).getByRole("button", { name: /^Remove/ }));
    expect(within(form()).queryByText("slip.jpg")).toBeNull();
  });

  const sendIn = (form: () => HTMLElement) =>
    within(form()).getByRole("button", { name: "Send for approval" });
  const add = (form: () => HTMLElement, file: File) =>
    // As the browser hands it over: the input's own filter is only a hint.
    fireEvent.change(within(form()).getByLabelText("Add a photo or a file"), {
      target: { files: [file] },
    });

  it("sends the day, the hours and the minutes picked, and says they were sent", async () => {
    const { user, form } = await start();
    await user.click(within(form()).getByRole("button", { name: /^Day, / }));
    const picked = screen
      .getAllByRole("gridcell")
      .find((cell) => cell.getAttribute("aria-selected") !== "true")!;
    const day = picked.dataset.day;
    await user.click(picked);
    await user.click(within(form()).getByRole("button", { name: /^Hours, / }));
    await user.click(screen.getByRole("option", { name: "3 hours" }));
    await user.click(
      within(form()).getByRole("button", { name: /^Minutes, / }),
    );
    await user.click(screen.getByRole("option", { name: "15 minutes" }));
    await user.click(sendIn(form));
    expect(state.create).toHaveBeenCalledWith({
      date: day,
      duration_minutes: 195,
      description: "Food bank",
    });
    expect(screen.getByText(PROFILE_RECORDS_WORDS.sent)).toBeInTheDocument();
  });

  it("puts the picked file itself up, where the API said", async () => {
    const { user, form } = await start();
    const file = new File(["x"], "slip.jpg", { type: "image/jpeg" });
    add(form, file);
    await user.click(sendIn(form));
    expect(state.put).toHaveBeenCalledWith({
      signedUrl: "https://upload.test/x",
      body: expect.any(File),
      contentType: "image/jpeg",
    });
    // Two files compare equal, so the very one is asked for.
    expect(state.put.mock.calls[0]![0].body).toBe(file);
  });

  it("says why a file can't be proof: its kind, or its size", async () => {
    const { form } = await start();
    add(form, new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(
      await screen.findByText(PROFILE_RECORDS_WORDS.proofWrongType),
    ).toBeInTheDocument();
    const large = new File(["x"], "slip.jpg", { type: "image/jpeg" });
    Object.defineProperty(large, "size", { value: 1024 ** 3 });
    add(form, large);
    expect(
      await screen.findByText(
        new RegExp(`^${PROFILE_RECORDS_WORDS.proofTooLarge}\\. `),
      ),
    ).toBeInTheDocument();
    expect(within(form()).queryByText("slip.jpg")).toBeNull();
  });

  it("Cancel with nothing typed just closes", async () => {
    const { user, form } = await start();
    await user.clear(within(form()).getByLabelText("What you did"));
    await user.click(within(form()).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("holds still while it sends: no Cancel, no Escape, and the file stays", async () => {
    let land = () => {};
    state.create.mockReturnValueOnce(
      new Promise<void>((resolve) => (land = resolve)),
    );
    const { user, form } = await start();
    add(form, new File(["x"], "slip.jpg", { type: "image/jpeg" }));
    const remove = { name: PROFILE_RECORDS_WORDS.removeProof };
    expect(within(form()).getByRole("button", remove)).toBeTruthy();
    await user.click(sendIn(form));
    expect(within(form()).getByRole("button", remove)).toBeDisabled();
    // Every field too, so what goes is what was read (#8900).
    for (const field of [
      within(form()).getByRole("textbox"),
      ...["Day", "Hours", "Minutes"].map((name) =>
        within(form()).getByRole("button", { name: new RegExp(name) }),
      ),
    ]) {
      expect(field).toBeDisabled();
    }
    expect(
      within(form()).getByRole("button", { name: "Cancel" }),
    ).toBeDisabled();
    expect(sendIn(form)).toHaveAttribute("aria-busy", "true");
    await user.keyboard("{Escape}");
    expect(form()).toBeInTheDocument();
    await act(async () => land());
    expect(
      screen.queryByRole("dialog", { name: "Log service hours" }),
    ).toBeNull();
  });
});
