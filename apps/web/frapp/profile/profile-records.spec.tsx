import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { ProfilePane } from "./profile-pane";

/**
 * Your Profile's Points and Hours tabs (#6454, 3D6, #7438; R9bRecord,
 * R9bHours, R15Profile): a tab only where its module is on, every line
 * behind the points, service entries as symbols, a not-approved entry
 * opened to who said no and their words, Log hours greyed until proof when
 * the chapter asks, and Withdraw asked first.
 */

const MAYA_ID = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({
  modules: new Set<string>(["points", "hours"]),
  permissions: [] as string[],
  workflows: undefined as { key: string; enabled: boolean }[] | undefined,
  entries: [] as Record<string, unknown>[],
  sessions: [] as Record<string, unknown>[],
  create: vi.fn(),
  requestUpload: vi.fn(),
  put: vi.fn(),
  remove: vi.fn(),
  proofUrl: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("../chat/chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: (key: string) => state.modules.has(key),
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentUser: () => ({
    data: {
      id: MAYA_ID,
      display_name: "Maya Kim",
      first_name: "Maya",
      last_name: "Kim",
    },
    isError: false,
  }),
  useMemberByUserId: () => ({ data: undefined }),
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
    nameFor: (id: string) => (id === "u-luke" ? "Luke Anders" : null),
  }),
  useUserSettings: () => ({ data: { status: "online" } }),
  useUpdateUserSettings: () => ({ mutate: vi.fn(), isPending: false }),
  useActiveChapterId: () => "chapter-1",
  useRequestAvatarUploadUrl: () => ({ mutateAsync: vi.fn() }),
  useConfirmAvatar: () => ({ mutateAsync: vi.fn() }),
  useRemoveAvatar: () => ({ mutate: vi.fn() }),
  useViewerUserId: () => MAYA_ID,
  usePermissionList: () => state.permissions,
  useOrgConfig: () => ({
    data: state.workflows ? { workflows: state.workflows } : undefined,
  }),
  useMyPoints: () => ({
    data: {
      balance: 164,
      transactions: [
        {
          id: "t1",
          amount: 10,
          category: "ATTENDANCE",
          description: "Chapter meeting",
          created_at: "2026-11-29T20:00:00",
        },
        {
          id: "t2",
          amount: -5,
          category: "FINE",
          description: "Missed house cleanup",
          created_at: "2026-11-21T15:00:00",
        },
      ],
    },
    isError: false,
  }),
  useActivityStanding: () => ({
    data: {
      points: { total: 164, rank: 3, ranked: 23, tied: 1, goal: null },
      required_events: null,
      service: {
        approved_minutes: 180,
        pending_minutes: 60,
        goal_minutes: 300,
      },
      study: { minutes: 390, week_start: "", goal_minutes: null },
      unavailable: [],
    },
  }),
  useServiceEntries: () => ({ data: state.entries, isError: false }),
  useStudySessions: () => ({ data: state.sessions, isError: false }),
  useGeofences: () => ({ data: [] }),
  useCreateServiceEntry: () => ({ mutateAsync: state.create }),
  useRequestServiceProofUploadUrl: () => ({ mutateAsync: state.requestUpload }),
  putSignedUpload: state.put,
  useDeleteServiceEntry: () => ({ mutate: state.remove, isPending: false }),
  useGetServiceProofUrl: () => ({ mutate: state.proofUrl }),
}));

const entry = (overrides: Record<string, unknown>) => ({
  id: "e",
  date: "2026-11-22",
  duration_minutes: 60,
  description: "Campus cleanup",
  status: "PENDING",
  proof_path: null,
  reviewed_by: null,
  review_comment: null,
  created_at: "2026-11-22T18:00:00",
  ...overrides,
});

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

beforeEach(() => {
  state.modules = new Set(["points", "hours"]);
  state.permissions = ["service:log"];
  state.workflows = undefined;
  state.sessions = [];
  state.entries = [
    entry({ id: "wait", description: "Campus cleanup", proof_path: "p/1.jpg" }),
    entry({
      id: "ok",
      date: "2026-11-14",
      duration_minutes: 120,
      description: "Food bank shift",
      status: "APPROVED",
      reviewed_by: "u-luke",
    }),
    entry({
      id: "no",
      date: "2026-11-01",
      description: "Tabling for the toy drive",
      status: "REJECTED",
      reviewed_by: "u-luke",
      review_comment: "The toy drive table was a chapter event.",
      proof_path: "p/2.jpg",
    }),
  ];
  state.create.mockReset().mockResolvedValue({});
  state.requestUpload.mockReset().mockResolvedValue({
    upload_url: "https://upload.test/x",
    storage_path: "proof/x.jpg",
  });
  state.put.mockReset().mockResolvedValue(undefined);
  state.remove.mockReset();
  state.proofUrl.mockReset();
  dropAllKeptDrafts();
});
afterEach(cleanup);

describe("tabs", () => {
  it("shows About, Points and Hours where the chapter uses both", () => {
    open();
    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["About", "Points", "Hours"]);
  });

  it("leaves out a tab whose module is off, and draws no tabs for About alone", () => {
    state.modules = new Set(["points"]);
    const { unmount } = open();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "About",
      "Points",
    ]);
    unmount();
    state.modules = new Set();
    open();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });
});

describe("Points", () => {
  it("draws the total this semester, the place, and every line behind it", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("tab", { name: "Points" }));
    expect(screen.getByText("164")).toBeTruthy();
    expect(screen.getByText(/This semester/)).toBeTruthy();
    expect(screen.getByText("· #3 of 23")).toBeTruthy();
    const history = screen.getByRole("list", { name: "History" });
    const rows = within(history).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("Chapter meeting")).toBeTruthy();
    expect(
      within(rows[0]!).getByText(/^Attendance · Sunday, November 29/),
    ).toBeTruthy();
    expect(within(rows[0]!).getByText("+10")).toBeTruthy();
    expect(within(rows[1]!).getByText("-5")).toBeTruthy();
  });
});

describe("Hours", () => {
  it("draws the two numbers and each entry's state as a symbol with its word", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("tab", { name: "Hours" }));
    expect(
      screen.getByRole("group", { name: "3 of 5 service hours" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("group", { name: "6.5 study hours this week" }),
    ).toBeTruthy();
    expect(screen.getByText("1 hour waiting for approval")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /^Service\s*3$/ })).toBeTruthy();
    const list = screen.getByRole("list", { name: "Service" });
    expect(
      within(list).getByRole("button", {
        name: /^Waiting for approval\. Sent /,
      }),
    ).toBeTruthy();
    expect(
      within(list).getByRole("button", { name: "Approved. Luke Anders" }),
    ).toBeTruthy();
    expect(
      within(list).getByRole("button", { name: "Not approved. Luke Anders" }),
    ).toBeTruthy();
    // No word pill: the symbols carry the state.
    expect(within(list).queryByText("Not approved")).toBeNull();
  });

  it("a not-approved entry opens to who said no and their words, with View and Log it again", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("tab", { name: "Hours" }));
    await user.click(
      screen.getByRole("button", { name: "Tabling for the toy drive" }),
    );
    expect(
      screen.getByRole("heading", { name: "Tabling for the toy drive" }),
    ).toBeTruthy();
    expect(screen.getByText("Luke Anders")).toBeTruthy();
    expect(
      screen.getByText("The toy drive table was a chapter event."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "View" }));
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
    await user.click(screen.getByRole("tab", { name: "Hours" }));
    await user.click(screen.getByRole("button", { name: "Campus cleanup" }));
    await user.click(screen.getByRole("button", { name: /More/ }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "View proof",
      "Withdraw",
    ]);
    expect(items[0]).not.toHaveClass("fr:text-bad");
    expect(items[1]).toHaveClass("fr:text-bad");
    await user.click(items[1]!);
    const ask = screen.getByRole("dialog", { name: "Withdraw these hours?" });
    expect(state.remove).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole("button", { name: "Withdraw" }));
    expect(state.remove).toHaveBeenCalledWith("wait", expect.anything());
  });
});

describe("Study rows", () => {
  const session = (overrides: Record<string, unknown>) => ({
    id: "s",
    geofence_id: null,
    status: "COMPLETED",
    start_time: "2026-12-08T12:00:00Z",
    end_time: "2026-12-08T13:30:00Z",
    last_heartbeat_at: "2026-12-08T13:30:00Z",
    paused_at: null,
    total_foreground_minutes: 90,
    points_awarded: true,
    ...overrides,
  });

  it("read as the phone's: 1h 30m, and a symbol only for no credit", async () => {
    const user = userEvent.setup();
    state.sessions = [
      session({ id: "done" }),
      session({
        id: "bg",
        status: "PAUSED_EXPIRED",
        total_foreground_minutes: 20,
      }),
      session({ id: "early", status: "EXPIRED", total_foreground_minutes: 40 }),
    ];
    open();
    await user.click(screen.getByRole("tab", { name: "Hours" }));
    await user.click(screen.getByRole("tab", { name: /^Study/ }));
    const list = screen.getByRole("list", { name: "Study" });
    expect(within(list).getByText("1h 30m")).toBeTruthy();
    expect(within(list).getByText("20m")).toBeTruthy();
    const symbols = within(list).getAllByRole("button", {
      name: /^Ended early/,
    });
    expect(symbols).toHaveLength(1);
    expect(symbols[0]!.getAttribute("aria-label")).toBe(
      "Ended early. No points · You left the study zone, or the app stopped reporting",
    );
  });
});

describe("who may log and withdraw", () => {
  it("a member without service:log sees no Log hours, no Log it again, and no Withdraw", async () => {
    const user = userEvent.setup();
    state.permissions = [];
    open();
    await user.click(screen.getByRole("tab", { name: "Hours" }));
    expect(screen.queryByRole("button", { name: "Log hours" })).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Tabling for the toy drive" }),
    );
    expect(screen.queryByRole("button", { name: "Log it again" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Back/ }));
    await user.click(screen.getByRole("button", { name: "Campus cleanup" }));
    await user.click(screen.getByRole("button", { name: /More/ }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["View proof"]);
  });

  it("an approver without service:log may still withdraw a waiting entry", async () => {
    const user = userEvent.setup();
    state.permissions = ["service:approve"];
    open();
    await user.click(screen.getByRole("tab", { name: "Hours" }));
    expect(screen.queryByRole("button", { name: "Log hours" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Campus cleanup" }));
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
    await user.click(screen.getByRole("tab", { name: "Hours" }));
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
    await user.click(screen.getByRole("tab", { name: "Hours" }));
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
    await user.click(screen.getByRole("tab", { name: "Hours" }));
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
});
