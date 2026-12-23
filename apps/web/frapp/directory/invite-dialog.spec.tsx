import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RUSH_INVITE_ADDRESS_HINT,
  RUSH_INVITE_LINK_TITLE,
  RUSH_INVITE_ONE_ADDRESS,
} from "@repo/hooks/rush-invite";
import { InviteDialog } from "./invite-dialog";

/**
 * Inviting (R15Directory, #6454 3D4): addresses become chips, a bad one
 * holds Send and says why, Send names how many and the role, and the
 * chapter's link is the other way in.
 */

const state = vi.hoisted(() => ({
  send: vi.fn(),
  makeLink: vi.fn(),
  makeOwnLink: vi.fn(),
  links: [] as unknown[],
  toast: vi.fn(),
}));

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useInviteRoleChoices: () => ({
    choices: [
      { id: "nm", name: "New Member", label: "New Member" },
      { id: "act", name: "Actives", label: "Actives" },
    ],
    defaultRole: "New Member",
  }),
  useEmailInvites: () => ({ mutate: state.send, isPending: false }),
}));
// The link row's reads sit past the barrel (`use-invite-link`).
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-invites")>()),
  useChapterLinks: () => ({
    data: { links: state.links, defaultRole: "New Member" },
  }),
  useCreateChapterLink: () => ({
    mutateAsync: state.makeLink,
    isPending: false,
  }),
  useCreateProspectLink: () => ({
    mutateAsync: state.makeOwnLink,
    isPending: false,
  }),
}));

function open() {
  return render(
    <InviteDialog open onOpenChange={vi.fn()} chapterName="Northfield" />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  state.links = [];
  state.makeLink.mockReset().mockReturnValue(new Promise(() => undefined));
});
afterEach(cleanup);

describe("InviteDialog", () => {
  it("turns typed addresses into chips and sends them at the role picked", async () => {
    open();
    expect(
      screen.getByRole("dialog", { name: "Invite to Northfield" }),
    ).toBeInTheDocument();
    const field = screen.getByRole("textbox", { name: "Email addresses" });
    await userEvent.type(field, "owen@example.edu,marcus@example.edu ");
    expect(
      screen.getByRole("button", { name: "Remove owen@example.edu" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Send 2" }));
    expect(state.send).toHaveBeenCalledWith(
      {
        role: "New Member",
        emails: ["owen@example.edu", "marcus@example.edu"],
      },
      expect.anything(),
    );
  });

  it("holds Send while one address is not finished, and says so", async () => {
    open();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Email addresses" }),
      "owen@example.edu liam.ortiz@ ",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Address unfinished");
    await userEvent.click(screen.getByRole("button", { name: /^Send/ }));
    expect(state.send).not.toHaveBeenCalled();
  });

  it("offers Make a link when the role has none, and Copy link when it does", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: "Make a link" }));
    expect(state.makeLink).toHaveBeenCalledWith({ role: "New Member" });
    cleanup();
    state.links = [
      {
        id: "l1",
        role: "New Member",
        status: "pending",
        token: "tok",
        expires_at: "2026-12-07T12:00:00Z",
      },
    ];
    open();
    expect(
      screen.getByRole("button", { name: "Copy the link" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/New Member · Works until/)).toBeInTheDocument();
  });

  it("copies the link that Make a link makes, and the button says how it went (#8554)", async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText");
    const made = {
      id: "l9",
      role: "New Member",
      status: "pending",
      token: "made-token",
      expires_at: "2026-12-07T12:00:00Z",
    };
    // What the hook does: the new link is in the list when the press hears back.
    state.makeLink.mockImplementation(async () => {
      state.links = [made];
      return made;
    });
    open();
    const pressed = screen.getByRole("button", { name: "Make a link" });
    await user.click(pressed);
    const button = await screen.findByRole("button", { name: "Copied" });
    expect(write).toHaveBeenCalledWith(
      `${window.location.origin}/join?token=made-token`,
    );
    // One button throughout, so the keyboard stays on it.
    expect(button).toBe(pressed);
    expect(button).toHaveFocus();

    write.mockRejectedValueOnce(new Error("refused"));
    await user.click(button);
    expect(
      await screen.findByRole("button", { name: "Couldn't copy" }),
    ).toBeInTheDocument();
  });

  it("closes on Escape when untouched and asks before discarding typed addresses", async () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <InviteDialog
        open
        onOpenChange={onOpenChange}
        chapterName="Northfield"
      />,
    );
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);

    onOpenChange.mockReset();
    rerender(
      <InviteDialog
        open
        onOpenChange={onOpenChange}
        chapterName="Northfield"
      />,
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "Email addresses" }),
      "owen@example.edu",
    );
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();

    // Discard closes and empties the form so the next open starts clean.
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);

    rerender(
      <InviteDialog
        open={false}
        onOpenChange={onOpenChange}
        chapterName="Northfield"
      />,
    );
    rerender(
      <InviteDialog
        open
        onOpenChange={onOpenChange}
        chapterName="Northfield"
      />,
    );
    expect(
      screen.getByRole("textbox", { name: "Email addresses" }),
    ).toHaveValue("");
    expect(
      screen.queryByRole("dialog", { name: "Discard your changes?" }),
    ).toBeNull();
  });

  it("closes without asking after a successful send", async () => {
    const onOpenChange = vi.fn();
    state.send.mockImplementation(
      (
        _input: unknown,
        options?: { onSuccess?: (answer: { failed: string[] }) => void },
      ) => {
        options?.onSuccess?.({ failed: [] });
      },
    );
    render(
      <InviteDialog
        open
        onOpenChange={onOpenChange}
        chapterName="Northfield"
      />,
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "Email addresses" }),
      "owen@example.edu ",
    );
    await userEvent.click(screen.getByRole("button", { name: "Send 1" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(
      screen.queryByRole("dialog", { name: "Discard your changes?" }),
    ).toBeNull();
  });

  it("starts from a prospect's address and role, and sends their id along", async () => {
    const onOpenChange = vi.fn();
    render(
      <InviteDialog
        open
        onOpenChange={onOpenChange}
        chapterName="Northfield"
        prospect={{
          candidateId: "p1",
          email: "oscar@example.edu",
          role: "Actives",
        }}
      />,
    );
    expect(
      screen.getByRole("button", { name: /As Actives/ }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Send 1" }));
    expect(state.send).toHaveBeenCalledWith(
      {
        role: "Actives",
        emails: ["oscar@example.edu"],
        rush_candidate_id: "p1",
      },
      expect.anything(),
    );
    // The address it came with isn't a change to lose.
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("makes a prospect a link of their own, not the chapter's for the role", async () => {
    state.links = [
      {
        id: "l1",
        role: "New Member",
        status: "pending",
        token: "tok",
        expires_at: "2026-12-07T12:00:00Z",
      },
    ];
    state.makeOwnLink.mockResolvedValue({
      id: "l2",
      role: "New Member",
      status: "pending",
      token: "own",
      expires_at: "2026-12-07T12:00:00Z",
    });
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText");
    render(
      <InviteDialog
        open
        onOpenChange={vi.fn()}
        chapterName="Northfield"
        prospect={{ candidateId: "p1", email: null, role: "New Member" }}
      />,
    );
    // It works once, so it isn't the link anyone can join with.
    expect(screen.getByText(RUSH_INVITE_LINK_TITLE)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Make a link" }));
    expect(
      await screen.findByRole("button", { name: "Copied" }),
    ).toBeInTheDocument();
    expect(state.makeOwnLink).toHaveBeenCalledWith({
      role: "New Member",
      rush_candidate_id: "p1",
    });
    expect(state.makeLink).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith(
      `${window.location.origin}/join?token=own`,
    );
  });

  it("goes to one address from a prospect: one join marks one prospect", async () => {
    render(
      <InviteDialog
        open
        onOpenChange={vi.fn()}
        chapterName="Northfield"
        prospect={{
          candidateId: "p1",
          email: "oscar@example.edu",
          role: null,
        }}
      />,
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "Email addresses" }),
      "marcus@example.edu ",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      RUSH_INVITE_ONE_ADDRESS,
    );
    await userEvent.click(screen.getByRole("button", { name: /^Send/ }));
    expect(state.send).not.toHaveBeenCalled();
  });

  it("waits for an address when the prospect has none", () => {
    render(
      <InviteDialog
        open
        onOpenChange={vi.fn()}
        chapterName="Northfield"
        prospect={{ candidateId: "p1", email: null, role: null }}
      />,
    );
    expect(
      screen.getByRole("button", { name: /As New Member/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(RUSH_INVITE_ADDRESS_HINT),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /^Send/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
