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
 * Inviting (R15Directory, #6454 3D4; #8315): addresses become chips, a bad
 * one holds Send and says why, Send names how many, Joins as picks a base
 * role and other roles, and the chapter's link that grants those roles sits
 * across from Send.
 */

const state = vi.hoisted(() => ({
  send: vi.fn(),
  makeLink: vi.fn(),
  makeOwnLink: vi.fn(),
  links: [] as unknown[],
  toast: vi.fn(),
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks/invite-role-choices", async (importOriginal) => {
  const NM = { id: "nm", name: "New Member", label: "New Member" };
  const ACT = { id: "act", name: "Actives", label: "Actives" };
  const SC = { id: "sc", name: "Social Chair", label: "Social Chair" };
  const EV = { id: "ev", name: "Everyone", label: "No role" };
  const roles = {
    choices: [EV, ACT, NM, SC],
    defaultRole: "New Member",
    everyone: EV,
    bases: [NM, ACT],
    extras: [SC],
  };
  return {
    ...(await importOriginal<
      typeof import("@repo/hooks/invite-role-choices")
    >()),
    useInviteRoleChoices: () => roles,
  };
});
// The draft's writes and the link row's reads sit past the barrel.
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-invites")>()),
  useEmailInvites: () => ({ mutate: state.send, isPending: false }),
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
  it("turns typed addresses into chips and sends them at the default role", async () => {
    open();
    expect(
      screen.getByRole("dialog", { name: "Invite to Northfield" }),
    ).toBeInTheDocument();
    const field = screen.getByRole("textbox", { name: "Email addresses" });
    await userEvent.type(field, "owen@example.edu,marcus@example.edu ");
    expect(
      screen.getByRole("button", { name: "Remove owen@example.edu" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(state.send).toHaveBeenCalledWith(
      {
        role: "New Member",
        extraRoles: [],
        emails: ["owen@example.edu", "marcus@example.edu"],
      },
      expect.anything(),
    );
  });

  it("picks a base role and other roles in the dialog's place, and sends with them all", async () => {
    open();
    await userEvent.click(
      screen.getByRole("button", { name: "Joins as, New Member" }),
    );
    await userEvent.click(screen.getByRole("radio", { name: "Actives" }));
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Social Chair" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(
      screen.getByRole("button", { name: "Joins as, Actives, Social Chair" }),
    ).toBeInTheDocument();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Email addresses" }),
      "owen@example.edu ",
    );
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(state.send).toHaveBeenCalledWith(
      {
        role: "Actives",
        extraRoles: ["Social Chair"],
        emails: ["owen@example.edu"],
      },
      expect.anything(),
    );
  });

  it("holds Send while one address is not finished, and says so", async () => {
    open();
    const line = screen.getByRole("textbox", { name: "Email addresses" });
    await userEvent.type(line, "owen@example.edu liam.ortiz@");
    // Still being typed: Send waits, and nothing is said in red yet. The
    // line that would say it is held, so saying it moves no button.
    const said = screen.getByRole("alert");
    expect(said).toHaveTextContent(/^$/);
    await userEvent.type(line, " ");
    expect(said).toHaveTextContent("Address unfinished");
    // The next one is half typed: only the one taken is said to be wrong.
    await userEvent.type(line, "sam");
    expect(said).toHaveTextContent("Address unfinished");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(state.send).not.toHaveBeenCalled();
  });

  it("keeps what is half typed when the box around it is pressed", async () => {
    open();
    const line = screen.getByRole("textbox", { name: "Email addresses" });
    await userEvent.type(line, "liam.ort");
    await userEvent.click(line.parentElement!);
    expect(line).toHaveFocus();
    expect(line).toHaveValue("liam.ort");
    expect(
      screen.queryByRole("button", { name: "Remove liam.ort" }),
    ).toBeNull();
  });

  it("offers Make a link when no link grants these roles, and Copy when one does", async () => {
    state.links = [
      {
        id: "l0",
        role: "New Member",
        extraRoles: ["Social Chair"],
        status: "pending",
        token: "other",
        expires_at: "2026-12-07T12:00:00Z",
      },
    ];
    open();
    await userEvent.click(screen.getByRole("button", { name: "Make a link" }));
    expect(state.makeLink).toHaveBeenCalledWith({
      role: "New Member",
      extraRoles: [],
    });
    cleanup();
    state.links = [
      {
        id: "l1",
        role: "New Member",
        extraRoles: [],
        status: "pending",
        token: "tok",
        expires_at: "2026-12-07T12:00:00Z",
      },
    ];
    open();
    expect(
      screen.getByRole("button", { name: "Copy the link" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Works until /)).toBeInTheDocument();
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

  it("closes from Cancel, and asks first over a typed address", async () => {
    const onOpenChange = vi.fn();
    render(
      <InviteDialog
        open
        onOpenChange={onOpenChange}
        chapterName="Northfield"
      />,
    );
    const cancel = () =>
      userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await cancel();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    onOpenChange.mockReset();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Email addresses" }),
      "owen@example.edu",
    );
    await cancel();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });

  it("goes back to the invite on Escape from Joins as, with the address kept", async () => {
    const onOpenChange = vi.fn();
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
    await userEvent.click(screen.getByRole("button", { name: /^Joins as/ }));
    expect(
      screen.getByRole("dialog", { name: "Joins as" }),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Discard your changes?" }),
    ).toBeNull();
    expect(
      screen.getByRole("textbox", { name: "Email addresses" }),
    ).toBeInTheDocument();
    expect(screen.getByText("owen@example.edu")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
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
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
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
      screen.getByRole("button", { name: "Joins as, Actives" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(state.send).toHaveBeenCalledWith(
      {
        role: "Actives",
        extraRoles: [],
        emails: ["oscar@example.edu"],
        rushCandidateId: "p1",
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
    expect(
      screen.getByText(/^One-time link, works until \w+, December \d+$/),
    ).toBeInTheDocument();
    expect(state.makeOwnLink).toHaveBeenCalledWith({
      role: "New Member",
      extraRoles: [],
      rushCandidateId: "p1",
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
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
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
      screen.getByRole("button", { name: "Joins as, New Member" }),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(RUSH_INVITE_ADDRESS_HINT),
    ).toBeInTheDocument();
    // The held line says nothing.
    expect(screen.getByRole("alert")).toHaveTextContent(/^\s*$/);
    expect(screen.getByRole("button", { name: "Send" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
