import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BLOCK_CONFIRM_BODY,
  BLOCK_CONFIRM_LABEL,
  BLOCK_NOT_A_MEMBER_BODY,
} from "@repo/chat-core/block-copy";
import { CHAT_MUTE_COPY } from "@repo/chat-core/chat-mute";
import { CHAT_TIMEOUT_COPY } from "@repo/chat-core/chat-timeout";
import type { MetIn } from "@repo/hooks/shared-conversations-cache";
import { BlockDialog, MuteDialog, TimeOutDialog } from "./moderation-dialogs";

const page = vi.hoisted(() => ({
  member: undefined as Record<string, unknown> | undefined,
  timeOut: vi.fn<(input: unknown) => Promise<undefined>>(async () => undefined),
  mute: vi.fn<(input: unknown) => Promise<undefined>>(async () => undefined),
  block: vi.fn<
    (
      id: string,
      on?: { onSuccess?: () => void; onError?: () => void },
    ) => Promise<unknown>
  >(() => Promise.resolve()),
  /** The conversation between chapters the block was told of. */
  metIn: null as MetIn | null,
  toast: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMemberByUserId: () => ({ data: page.member }),
  useNowDate: () => new Date("2026-12-10T12:00:00Z"),
  useTimeOutMember: () => ({ isPending: false, mutateAsync: page.timeOut }),
  useLiftChatTimeout: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useMuteMember: () => ({ isPending: false, mutateAsync: page.mute }),
  useUnmuteMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useBlockMember: (met: MetIn | null) => {
    page.metIn = met;
    return { isPending: false, mutateAsync: page.block };
  },
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(page.toast),
}));

/** Today's moderation forms in the new look (#7590). */
beforeEach(() => {
  page.member = {
    id: "mem-sam",
    viewer_can_timeout: true,
    viewer_can_mute: true,
  };
  page.timeOut.mockClear();
  page.mute.mockClear();
  page.block.mockReset();
  page.toast.mockClear();
});
afterEach(cleanup);

const SAM = { userId: "sam", name: "Sam" };

describe("Time out", () => {
  it("times them out for the length picked", async () => {
    const onClose = vi.fn();
    render(<TimeOutDialog target={SAM} onClose={onClose} />);
    await userEvent.click(screen.getByRole("radio", { name: "1 day" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: CHAT_TIMEOUT_COPY.commit }),
    );
    expect(page.timeOut).toHaveBeenCalledWith({
      memberId: "mem-sam",
      duration: "1d",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("says in an error toast that it didn't go, and Try again sends it", async () => {
    page.timeOut.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const onClose = vi.fn();
    render(<TimeOutDialog target={SAM} onClose={onClose} />);
    await userEvent.click(
      screen.getByRole("button", { name: CHAT_TIMEOUT_COPY.commit }),
    );
    await waitFor(() =>
      expect(page.toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error" }),
      ),
    );
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => page.toast.mock.calls[0]![0].retry());
    expect(page.timeOut).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalled();
  });

  it("says when they rank too high, and sends nothing", async () => {
    page.member = { id: "mem-sam", viewer_can_timeout: false };
    render(<TimeOutDialog target={SAM} onClose={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      CHAT_TIMEOUT_COPY.outOfReach,
    );
    await userEvent.click(
      screen.getByRole("button", { name: CHAT_TIMEOUT_COPY.commit }),
    );
    expect(page.timeOut).not.toHaveBeenCalled();
  });

  it("closes on Escape when untouched and asks before discarding a picked length", async () => {
    const onClose = vi.fn();
    render(<TimeOutDialog target={SAM} onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    onClose.mockReset();
    await userEvent.click(screen.getByRole("radio", { name: "1 day" }));
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });
});

describe("Mute", () => {
  it("mutes in the message's channel, or in all of them", async () => {
    const target = { ...SAM, channel: { id: "c1", name: "general" } };
    render(<MuteDialog target={target} onClose={vi.fn()} />);
    await userEvent.click(
      screen.getByRole("button", { name: CHAT_MUTE_COPY.commit }),
    );
    expect(page.mute).toHaveBeenLastCalledWith({
      memberId: "mem-sam",
      channelId: "c1",
    });
    await userEvent.click(
      screen.getByRole("radio", { name: CHAT_MUTE_COPY.everywhere }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: CHAT_MUTE_COPY.commit }),
    );
    expect(page.mute).toHaveBeenLastCalledWith({
      memberId: "mem-sam",
      channelId: null,
    });
  });

  it("closes on Escape when untouched and asks before discarding a changed scope", async () => {
    const onClose = vi.fn();
    const target = { ...SAM, channel: { id: "c1", name: "general" } };
    render(<MuteDialog target={target} onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    onClose.mockReset();
    await userEvent.click(
      screen.getByRole("radio", { name: CHAT_MUTE_COPY.everywhere }),
    );
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });
});

describe("Block", () => {
  it("asks first, then blocks", async () => {
    render(
      <BlockDialog target={SAM} onClose={vi.fn()} onNotAMember={vi.fn()} />,
    );
    expect(page.block).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveTextContent(BLOCK_CONFIRM_BODY);
    await userEvent.click(
      screen.getByRole("button", { name: BLOCK_CONFIRM_LABEL }),
    );
    expect(page.block).toHaveBeenCalledWith("sam", expect.anything());
  });

  it("says which conversation between chapters they are in", () => {
    render(
      <BlockDialog
        target={SAM}
        onClose={vi.fn()}
        onNotAMember={vi.fn()}
        met={{ channelId: "c-presidents" }}
      />,
    );
    expect(page.metIn).toEqual({ channelId: "c-presidents" });
  });

  it("says once whoever sent a request is blocked, and not when it failed", async () => {
    const onBlocked = vi.fn();
    render(
      <BlockDialog
        target={SAM}
        onClose={vi.fn()}
        onNotAMember={vi.fn()}
        met={{ requestId: "q-1" }}
        onBlocked={onBlocked}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: BLOCK_CONFIRM_LABEL }),
    );
    const [, on] = page.block.mock.calls[0]!;
    on?.onError?.();
    expect(onBlocked).not.toHaveBeenCalled();
    on?.onSuccess?.();
    expect(onBlocked).toHaveBeenCalledOnce();
  });

  it("stops offering Block for someone the API says has left", async () => {
    page.block.mockRejectedValue({ status: 404, message: "Member not found" });
    const onNotAMember = vi.fn();
    render(
      <BlockDialog
        target={SAM}
        onClose={vi.fn()}
        onNotAMember={onNotAMember}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: BLOCK_CONFIRM_LABEL }),
    );
    expect(onNotAMember).toHaveBeenCalledWith("sam");
    expect(String(page.toast.mock.calls[0]?.[0]?.line)).toContain(
      BLOCK_NOT_A_MEMBER_BODY,
    );
  });
});
