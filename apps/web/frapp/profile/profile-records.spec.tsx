import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { serviceEntriesFixture } from "@repo/hooks/profile-records-fixtures";
import {
  PROFILE_RECORDS_WORDS,
  profileOpening,
} from "@repo/hooks/profile-records";
import { Toaster } from "@repo/ui/web/toast";
import { ProfilePane } from "./profile-pane";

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
  standingComing: false,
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

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/chat",
}));
vi.mock("../chat/chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: (key: string) => state.modules.has(key),
  }),
  usePaidWriteHold: () => ({ hold: null, loading: false }),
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
}));
// Your study sessions and timer (#8758), with nothing pressed here.
vi.mock("@repo/hooks/use-study-hours", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyStudyHours: () => ({
    data: { can_start: true, running: null, sessions: [] },
    isError: false,
  }),
  useNextStudySessions: () => ({ sessions: [], coming: false }),
  useRefreshStudyHours: () => vi.fn(),
  useStartStudyTimer: () => ({ mutate: vi.fn(), isPending: false }),
  useStopStudyTimer: () => ({ mutate: vi.fn(), isPending: false }),
  useRemoveStudySession: () => ({ mutate: vi.fn(), isPending: false }),
}));
// About's own reads (Pick your roles, More details) aren't this spec's:
// `profile-pane.spec.tsx` covers them.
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

function dir() {
  return {
    viewerId: MAYA_ID,
    classWord: "Pledge class",
    classNameOf: () => null,
    can: { invite: false, giveRole: false, seesPhoneReach: false },
    roles: [],
    givableRoles: [],
    heldRolesOf: () => [],
  } as never;
}

function open() {
  return render(<ProfilePane dir={dir()} onClose={vi.fn()} />);
}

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
  state.standingComing = false;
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
afterEach(cleanup);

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
    const shown = () => screen.getByRole("button", { name: VIEW_WORD });
    open();
    await user.click(screen.getByRole("button", { name: STUDY }));
    expect(onPage("Hours")).toBe(true);
    expect(shown()).toHaveTextContent(/^Study$/);
    await user.click(screen.getByRole("button", { name: /Profile/ }));
    await user.click(screen.getByRole("button", { name: HOURS }));
    expect(shown()).toHaveTextContent(/^Service$/);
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
});

describe("a page from the address (3D7, #7439)", () => {
  const pane = (
    opening: ReturnType<typeof profileOpening>,
    more: Partial<Parameters<typeof ProfilePane>[0]> = {},
  ) => (
    <ProfilePane dir={dir()} onClose={vi.fn()} opening={opening} {...more} />
  );

  it("opens the page `?open=` names, Hours on the view it names", () => {
    const { unmount } = render(pane(profileOpening("points")));
    expect(onPage("Points")).toBe(true);
    unmount();
    render(pane(profileOpening("study")));
    expect(onPage("Hours")).toBe(true);
    expect(screen.getByRole("button", { name: VIEW_WORD })).toHaveTextContent(
      /^Study$/,
    );
  });

  it("falls back to your Profile when the chapter turned the module off", () => {
    state.modules = new Set(["hours"]);
    render(pane(profileOpening("points")));
    expect(onPage("Profile")).toBe(true);
  });

  it("moves to the page a new address names while open, and says a picked page back", async () => {
    const user = userEvent.setup();
    const onDoor = vi.fn();
    const { rerender } = render(pane(profileOpening(null), { onDoor: onDoor }));
    expect(onPage("Profile")).toBe(true);
    rerender(pane(profileOpening("points"), { onDoor: onDoor }));
    expect(onPage("Points")).toBe(true);
    await user.click(screen.getByRole("button", { name: /Profile/ }));
    expect(onDoor).toHaveBeenLastCalledWith(null);
    await user.click(screen.getByRole("button", { name: HOURS }));
    expect(onDoor).toHaveBeenLastCalledWith("service");
    expect(onPage("Hours")).toBe(true);
  });

  it("opens Log hours once for New's mark, and drops the mark", () => {
    const onLogOpened = vi.fn();
    render(pane(profileOpening("service", "1"), { onLogOpened: onLogOpened }));
    expect(
      screen.getByRole("dialog", { name: "Log service hours" }),
    ).toBeTruthy();
    expect(onLogOpened).toHaveBeenCalledTimes(1);
  });

  it("opens no Log hours for a member who can't log", () => {
    state.permissions = [];
    const onLogOpened = vi.fn();
    render(pane(profileOpening("service", "1"), { onLogOpened: onLogOpened }));
    expect(
      screen.queryByRole("dialog", { name: "Log service hours" }),
    ).toBeNull();
    expect(onLogOpened).not.toHaveBeenCalled();
  });

  it("draws nothing under Hours' two numbers until they are here, so nothing moves", () => {
    state.standingComing = true;
    render(pane(profileOpening("service")));
    expect(
      screen.getByRole("status", { name: "Loading your hours" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: VIEW_WORD })).toBeNull();
  });

  it("keeps an open Log hours as the numbers arrive under it", () => {
    state.standingComing = true;
    const { rerender } = render(pane(profileOpening("service", "1")));
    const dialog = screen.getByRole("dialog", { name: "Log service hours" });
    state.standingComing = false;
    rerender(pane(profileOpening("service", "1")));
    expect(screen.getByRole("dialog", { name: "Log service hours" })).toBe(
      dialog,
    );
    expect(
      screen.queryByRole("status", { name: "Loading your hours" }),
    ).toBeNull();
  });

  it("draws no Points until your place is known, so its card doesn't change", () => {
    state.standingComing = true;
    render(pane(profileOpening("points")));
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
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("Chapter meeting")).toBeTruthy();
    expect(within(rows[0]!).getByText("Attendance")).toBeTruthy();
    expect(within(rows[0]!).getByText("29")).toBeTruthy();
    expect(within(rows[0]!).getByText("+10")).toBeTruthy();
    expect(
      within(rows[0]!).getByText(
        "Chapter meeting, Attendance · Sunday, November 29, plus 10 points",
      ),
    ).toBeTruthy();
    expect(within(rows[1]!).getByText("-5")).toBeTruthy();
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
        .getAllByRole("button")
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
      screen.getByRole("button", { name: /^Tabling for the toy drive, / }),
    );
    expect(
      screen.getByRole("heading", { name: "Tabling for the toy drive" }),
    ).toBeTruthy();
    expect(screen.getByText("Luke Anders")).toBeTruthy();
    expect(
      screen.getByText("The toy drive table was a chapter event."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "View proof" }));
    expect(state.proofUrl).toHaveBeenCalledWith("no", expect.anything());
    await user.click(screen.getByRole("button", { name: "Log it again" }));
    expect(
      screen.getByRole("dialog", { name: "Log service hours" }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText("What you did") as HTMLInputElement).value,
    ).toBe("Tabling for the toy drive");
  });

  it("Withdraw on a waiting entry is last, red, and asked first", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: HOURS }));
    await user.click(screen.getByRole("button", { name: /^Campus cleanup, / }));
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
      screen.getByRole("button", { name: /^Tabling for the toy drive, / }),
    );
    expect(screen.queryByRole("button", { name: "Log it again" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Back/ }));
    await user.click(screen.getByRole("button", { name: /^Campus cleanup, / }));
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
    await user.click(screen.getByRole("button", { name: /^Campus cleanup, / }));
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
