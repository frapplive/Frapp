import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MuteMemberDialog } from "./mute-member-dialog";

const muteMutateAsync = vi.fn();
const unmuteMutateAsync = vi.fn();
const profile: { data: Record<string, unknown> | undefined } = {
  data: undefined,
};

vi.mock("@repo/hooks", () => ({
  useMemberByUserId: () => profile,
  useMuteMember: () => ({ mutateAsync: muteMutateAsync, isPending: false }),
  useUnmuteMember: () => ({
    mutateAsync: unmuteMutateAsync,
    isPending: false,
  }),
}));

vi.mock("@repo/hooks/error-copy", () => ({
  errorCopy: (_error: unknown, fallback: string) => fallback,
}));

/** Chat mutes (#6334): the form's Where, from a message or the profile. */
describe("MuteMemberDialog", () => {
  beforeEach(() => {
    muteMutateAsync.mockReset().mockResolvedValue({});
    unmuteMutateAsync.mockReset().mockResolvedValue({});
    profile.data = { id: "m1", viewer_can_mute: true, chat_mutes: [] };
  });

  const fromMessage = {
    userId: "u1",
    name: "Alex",
    channel: { id: "ch-1", name: "general" },
  };

  it("mutes in the message's channel by default", async () => {
    const user = userEvent.setup();
    render(<MuteMemberDialog target={fromMessage} onClose={vi.fn()} />);
    expect(
      screen.getByRole("heading", { name: "Mute Alex in #general" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mute" }));
    await waitFor(() =>
      expect(muteMutateAsync).toHaveBeenCalledWith({
        memberId: "m1",
        channelId: "ch-1",
        reason: "",
      }),
    );
  });

  it("mutes in all channels when All channels is picked", async () => {
    const user = userEvent.setup();
    render(<MuteMemberDialog target={fromMessage} onClose={vi.fn()} />);
    await user.click(screen.getByRole("radio", { name: "All channels" }));
    expect(
      screen.getByRole("heading", { name: "Mute Alex in all channels" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mute" }));
    await waitFor(() =>
      expect(muteMutateAsync).toHaveBeenCalledWith({
        memberId: "m1",
        channelId: null,
        reason: "",
      }),
    );
  });

  it("from the profile, offers all channels only", () => {
    render(
      <MuteMemberDialog
        target={{ userId: "u1", name: "Alex", channel: null }}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Mute Alex in all channels" }),
    ).toBeInTheDocument();
  });

  it("offers Unmute where a mute already holds", async () => {
    const user = userEvent.setup();
    profile.data = {
      id: "m1",
      viewer_can_mute: true,
      chat_mutes: [{ channel_id: null, reason: "spam" }],
    };
    render(<MuteMemberDialog target={fromMessage} onClose={vi.fn()} />);
    await user.click(screen.getByRole("radio", { name: "All channels" }));
    expect(
      screen.getByText("Muted in all channels · spam"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Unmute in all channels" }),
    );
    await waitFor(() =>
      expect(unmuteMutateAsync).toHaveBeenCalledWith({
        memberId: "m1",
        channelId: null,
      }),
    );
  });

  it("says so, and offers no Mute, for a member ranked too high", () => {
    profile.data = { id: "m1", viewer_can_mute: false, chat_mutes: [] };
    render(<MuteMemberDialog target={fromMessage} onClose={vi.fn()} />);
    expect(
      screen.getByText("You can only mute members ranked below you."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mute" })).toBeDisabled();
  });
});
