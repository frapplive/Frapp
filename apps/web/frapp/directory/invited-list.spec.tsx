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

beforeEach(() => {
  vi.clearAllMocks();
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
});
