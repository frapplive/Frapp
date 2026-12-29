import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InvitedList } from "./invited-list";

/**
 * Who has not joined yet (R15Directory, #6454 3D4): Waiting and the last 14
 * days, a row's symbol with its word, and the row's menu: Copy the link,
 * Send again, and Take it back last, after asking.
 */

const state = vi.hoisted(() => ({
  revoke: vi.fn(),
  resend: vi.fn(),
  toast: vi.fn(),
  asks: {} as Record<string, unknown>,
  invite: vi.fn(),
  dismiss: vi.fn(),
  retryAsks: vi.fn(),
  readAsks: vi.fn(),
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-invites")>()),
  useRevokeInvite: () => ({ mutate: state.revoke, isPending: false }),
  useEmailInvites: () => ({ mutate: state.resend, isPending: false }),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMarkJoinRequestNoticesSeen: state.readAsks,
}));
vi.mock("@repo/hooks/use-join-requests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-join-requests")>()),
  useJoinRequests: () => state.asks,
}));

const now = new Date();
const base = {
  token: "tok",
  role: "New Member",
  reusable: false,
  created_at: now.toISOString(),
  expires_at: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
  invited_by_id: "me",
  invited_by_name: "Maya Kim",
  joined_user_id: null,
  joined_name: null,
  joined_at: null,
  use_count: 0,
};

function dir() {
  return {
    viewerId: "me",
    invited: {
      status: "ready",
      waiting: [
        { ...base, id: "i1", email: "owen@example.edu", status: "pending" },
      ],
      recent: [
        {
          ...base,
          id: "i2",
          email: null,
          status: "joined",
          joined_user_id: "u9",
          joined_name: "Grant Pruitt",
          joined_at: now.toISOString(),
        },
      ],
    },
  } as never;
}

const NO_ASKS = {
  rows: [] as unknown[],
  loading: false,
  failed: false,
  error: null,
  retry: state.retryAsks,
  retrying: false,
  inviting: () => false,
  invite: state.invite,
  dismiss: state.dismiss,
};
const SAM = {
  id: "ask-1",
  name: "Sam Reyes",
  school_email: "sam@northfield.edu",
  asked_at: now.toISOString(),
};

beforeEach(() => {
  vi.clearAllMocks();
  state.asks = NO_ASKS;
});
afterEach(cleanup);

describe("InvitedList", () => {
  it("lists who is waiting and who joined lately, each with its symbol", () => {
    render(<InvitedList dir={dir()} />);
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.getByText("In the last 14 days")).toBeInTheDocument();
    expect(screen.getByText("owen@example.edu")).toBeInTheDocument();
    expect(
      screen.getByText("As New Member · Sent today by you"),
    ).toBeInTheDocument();
    expect(screen.getByText("Grant Pruitt")).toBeInTheDocument();
    // A joined row has nothing left to do.
    expect(
      screen.queryByRole("button", { name: "Actions for Grant Pruitt" }),
    ).toBeNull();
  });

  it("puts Take it back last in the menu and asks before it", async () => {
    render(<InvitedList dir={dir()} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Actions for owen@example.edu" }),
    );
    const items = screen.getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual([
      "Copy the link",
      "Send again",
      "Take it back",
    ]);
    await userEvent.click(items[2]!);
    const dialog = screen.getByRole("dialog", {
      name: "Take back the invite to owen@example.edu?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Take it back" }),
    );
    expect(state.revoke).toHaveBeenCalledWith("i1", expect.anything());
  });

  it("sends an emailed invite again at its role", async () => {
    render(<InvitedList dir={dir()} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Actions for owen@example.edu" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Send again" }));
    expect(state.resend).toHaveBeenCalledWith(
      { role: "New Member", emails: ["owen@example.edu"] },
      expect.anything(),
    );
  });

  it("says it couldn't read who asked, over the rest of the list", async () => {
    state.asks = {
      ...NO_ASKS,
      failed: true,
      error: { statusCode: 503, message: "down" },
    };
    render(<InvitedList dir={dir()} />);
    expect(
      screen.getByText("Couldn't load who asked to join"),
    ).toBeInTheDocument();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.retryAsks).toHaveBeenCalled();
  });

  it("lists who asked to join a council over an empty list, to invite or dismiss (#8757)", async () => {
    state.asks = { ...NO_ASKS, rows: [SAM] };
    const nobody = {
      viewerId: "me",
      invited: { status: "ready", waiting: [], recent: [] },
    } as never;
    render(<InvitedList dir={nobody} />);
    expect(screen.getByText("Asked to join")).toBeInTheDocument();
    expect(screen.getByText("sam@northfield.edu")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Invite Sam Reyes" }),
    );
    expect(state.invite).toHaveBeenCalledWith(SAM);
    await userEvent.click(
      screen.getByRole("button", { name: "Actions for Sam Reyes" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Dismiss" }));
    expect(state.dismiss).toHaveBeenCalledWith(SAM);
  });

  it("reads the notices of who asked once it shows them, and not before (#9332)", () => {
    const nobody = {
      viewerId: "me",
      invited: { status: "ready", waiting: [], recent: [] },
    } as never;
    state.asks = { ...NO_ASKS, loading: true };
    const { rerender } = render(<InvitedList dir={nobody} />);
    expect(state.readAsks).not.toHaveBeenCalled();
    // It couldn't load who asked, so nobody has seen the ask.
    state.asks = { ...NO_ASKS, failed: true, error: new Error("down") };
    rerender(<InvitedList dir={nobody} />);
    expect(state.readAsks).not.toHaveBeenCalled();
    state.asks = { ...NO_ASKS, rows: [SAM] };
    rerender(<InvitedList dir={nobody} />);
    expect(state.readAsks).toHaveBeenCalledWith({ enabled: true });
    cleanup();
    // Someone else answered it: there is nothing left to see.
    state.readAsks.mockClear();
    state.asks = NO_ASKS;
    render(<InvitedList dir={nobody} />);
    expect(state.readAsks).toHaveBeenCalledWith({ enabled: true });
  });
});
