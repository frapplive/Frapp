/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  BLOCK_FAILURE_BODY,
  BLOCK_NOT_A_MEMBER_BODY,
  blockConfirmBody,
  blockConfirmTitle,
  blockedLine,
  blockFailedTitle,
} from "@repo/chat-core/block-copy";
import { CHAT_MUTE_COPY } from "@repo/chat-core/chat-mute";
import { CHAT_TIMEOUT_COPY } from "@repo/chat-core/chat-timeout";
import { CHAT_TIMEOUT_DURATIONS } from "@repo/validation";
import {
  TIMEOUT_DURATIONS,
  useBlockForm,
  useMuteForm,
  useTimeOutForm,
  type BlockTarget,
  type ModerationTarget,
  type MuteTarget,
} from "./moderation-forms";

const SAM: ModerationTarget = { userId: "u-sam", name: "Sam" };
const ALEX: ModerationTarget = { userId: "u-alex", name: "Alex" };
const NOW = new Date("2026-12-10T12:00:00Z");
const ACTIVE_UNTIL = "2026-12-10T13:00:00Z";

function makeToasts() {
  return { say: vi.fn(), sayFailed: vi.fn() };
}

describe("TIMEOUT_DURATIONS", () => {
  it("maps every validation timeout duration key and label", () => {
    expect(TIMEOUT_DURATIONS).toEqual(
      CHAT_TIMEOUT_DURATIONS.map((d) => ({ value: d.key, label: d.label })),
    );
  });
});

describe("useTimeOutForm", () => {
  it("submits timeout with chosen duration and reason, closes, and toasts", async () => {
    const onClose = vi.fn();
    const toasts = makeToasts();
    const mutateAsync = vi.fn(async () => undefined);
    const liftAsync = vi.fn(async () => undefined);

    const { result } = renderHook(() =>
      useTimeOutForm({
        target: SAM,
        onClose,
        profile: { data: { id: "mem-sam", viewer_can_timeout: true } },
        now: NOW,
        timeOut: { isPending: false, mutateAsync },
        lift: { isPending: false, mutateAsync: liftAsync },
        toasts,
      }),
    );

    expect(result.current.open).toBe(true);
    expect(result.current.duration).toBe("1h");
    expect(result.current.changed).toBe(false);
    expect(result.current.unmet).toBeNull();
    expect(result.current.outOfReach).toBe(false);

    act(() => {
      result.current.setDuration("1d");
      result.current.setReason("Spamming");
    });
    expect(result.current.changed).toBe(true);

    act(() => {
      result.current.submit();
    });

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({
      memberId: "mem-sam",
      duration: "1d",
      reason: "Spamming",
    });
    expect(toasts.say).toHaveBeenCalledWith(CHAT_TIMEOUT_COPY.done("Sam"));
  });

  it("resets duration, reason, and failure when the target changes", async () => {
    const mutateAsync = vi.fn(async () => {
      throw { status: 403, message: "Server refused" };
    });

    const { result, rerender } = renderHook(
      ({ target }: { target: ModerationTarget | null }) =>
        useTimeOutForm({
          target,
          onClose: vi.fn(),
          profile: { data: { id: "mem-sam", viewer_can_timeout: true } },
          now: NOW,
          timeOut: { isPending: false, mutateAsync },
          lift: { isPending: false, mutateAsync: vi.fn(async () => undefined) },
          toasts: makeToasts(),
        }),
      { initialProps: { target: SAM as ModerationTarget | null } },
    );

    act(() => {
      result.current.setDuration("1w");
      result.current.setReason("Flood");
      result.current.submit();
    });
    await waitFor(() => expect(result.current.failure).toBe("Server refused"));

    rerender({ target: ALEX });
    expect(result.current.duration).toBe("1h");
    expect(result.current.reason).toBe("");
    expect(result.current.failure).toBeNull();
  });

  it("blocks submission and exposes outOfReach when viewer_can_timeout is false", () => {
    const mutateAsync = vi.fn(async () => undefined);
    const liftAsync = vi.fn(async () => undefined);

    const { result } = renderHook(() =>
      useTimeOutForm({
        target: SAM,
        onClose: vi.fn(),
        profile: {
          data: {
            id: "mem-sam",
            viewer_can_timeout: false,
            chat_timeout_until: ACTIVE_UNTIL,
            chat_timeout_reason: "Loud",
          },
        },
        now: NOW,
        timeOut: { isPending: false, mutateAsync },
        lift: { isPending: false, mutateAsync: liftAsync },
        toasts: makeToasts(),
      }),
    );

    expect(result.current.allowed).toBe(false);
    expect(result.current.outOfReach).toBe(true);
    expect(result.current.unmet).toBe(CHAT_TIMEOUT_COPY.outOfReachWord);
    expect(result.current.running).toContain("Loud");
    expect(result.current.canLift).toBe(false);

    act(() => {
      result.current.submit();
      result.current.liftTimeout();
    });
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(liftAsync).not.toHaveBeenCalled();
  });

  it("lifts an active timeout and reports lift errors without closing", async () => {
    const onClose = vi.fn();
    const toasts = makeToasts();
    const liftAsync = vi
      .fn<() => Promise<undefined>>()
      .mockRejectedValueOnce({ status: 403, message: "Rank changed" })
      .mockResolvedValueOnce(undefined);

    const { result } = renderHook(() =>
      useTimeOutForm({
        target: SAM,
        onClose,
        profile: {
          data: {
            id: "mem-sam",
            viewer_can_timeout: true,
            chat_timeout_until: ACTIVE_UNTIL,
            chat_timeout_reason: "Flooding",
          },
        },
        now: NOW,
        timeOut: { isPending: false, mutateAsync: vi.fn(async () => undefined) },
        lift: { isPending: false, mutateAsync: liftAsync },
        toasts,
      }),
    );

    expect(result.current.canLift).toBe(true);
    expect(result.current.running).toContain("Flooding");

    act(() => {
      result.current.liftTimeout();
    });
    await waitFor(() => expect(result.current.failure).toBe("Rank changed"));
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      result.current.liftTimeout();
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(result.current.failure).toBeNull();
    expect(toasts.say).toHaveBeenCalledWith(CHAT_TIMEOUT_COPY.lifted("Sam"));
  });

  it("blocks close while a timeout or lift mutation is pending", () => {
    const onClose = vi.fn();
    const { result, rerender } = renderHook(
      ({ timeOutPending, liftPending }) =>
        useTimeOutForm({
          target: SAM,
          onClose,
          profile: { data: { id: "mem-sam", viewer_can_timeout: true } },
          now: NOW,
          timeOut: {
            isPending: timeOutPending,
            mutateAsync: vi.fn(async () => undefined),
          },
          lift: {
            isPending: liftPending,
            mutateAsync: vi.fn(async () => undefined),
          },
          toasts: makeToasts(),
        }),
      { initialProps: { timeOutPending: true, liftPending: false } },
    );

    act(() => result.current.close());
    expect(onClose).not.toHaveBeenCalled();

    rerender({ timeOutPending: false, liftPending: true });
    act(() => result.current.close());
    expect(onClose).not.toHaveBeenCalled();

    rerender({ timeOutPending: false, liftPending: false });
    act(() => result.current.close());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("useMuteForm", () => {
  const generalTarget: MuteTarget = {
    ...SAM,
    channel: { id: "c1", name: "general" },
  };
  const announcementsTarget: MuteTarget = {
    ...SAM,
    channel: { id: "c2", name: "announcements" },
  };
  const profileTarget: MuteTarget = { ...SAM, channel: null };

  it("defaults to channel scope from a message and everywhere from a profile", () => {
    const { result, rerender } = renderHook(
      ({ target }: { target: MuteTarget | null }) =>
        useMuteForm({
          target,
          onClose: vi.fn(),
          profile: { data: { id: "mem-sam", viewer_can_mute: true } },
          mute: { isPending: false, mutateAsync: vi.fn(async () => undefined) },
          unmute: {
            isPending: false,
            mutateAsync: vi.fn(async () => undefined),
          },
          toasts: makeToasts(),
        }),
      { initialProps: { target: profileTarget as MuteTarget | null } },
    );

    expect(result.current.scope).toBe("everywhere");
    expect(result.current.scopes).toBeNull();
    expect(result.current.changed).toBe(false);
    expect(result.current.title).toBe(CHAT_MUTE_COPY.title("Sam", null));

    rerender({ target: generalTarget });
    expect(result.current.scope).toBe("channel");
    expect(result.current.scopes).toEqual([
      { value: "channel", label: "#general" },
      { value: "everywhere", label: CHAT_MUTE_COPY.everywhere },
    ]);
    expect(result.current.changed).toBe(false);
    expect(result.current.title).toBe(CHAT_MUTE_COPY.title("Sam", "general"));
  });

  it("resets scope, reason, and failure when the composite user+channel key changes", async () => {
    const muteAsync = vi.fn(async () => {
      throw new Error("boom");
    });

    const { result, rerender } = renderHook(
      ({ target }: { target: MuteTarget | null }) =>
        useMuteForm({
          target,
          onClose: vi.fn(),
          profile: { data: { id: "mem-sam", viewer_can_mute: true } },
          mute: { isPending: false, mutateAsync: muteAsync },
          unmute: {
            isPending: false,
            mutateAsync: vi.fn(async () => undefined),
          },
          toasts: makeToasts(),
        }),
      { initialProps: { target: generalTarget as MuteTarget | null } },
    );

    act(() => {
      result.current.setScope("everywhere");
      result.current.setReason("Off topic");
      result.current.submit();
    });
    await waitFor(() =>
      expect(result.current.failure).toBe(CHAT_MUTE_COPY.failed),
    );
    expect(result.current.changed).toBe(true);

    rerender({ target: announcementsTarget });
    expect(result.current.scope).toBe("channel");
    expect(result.current.reason).toBe("");
    expect(result.current.failure).toBeNull();
    expect(result.current.changed).toBe(false);
  });

  it("tracks active mutes per scope and unmutes the selected scope", async () => {
    const onClose = vi.fn();
    const toasts = makeToasts();
    const unmuteAsync = vi.fn(async () => undefined);

    const { result } = renderHook(() =>
      useMuteForm({
        target: generalTarget,
        onClose,
        profile: {
          data: {
            id: "mem-sam",
            viewer_can_mute: true,
            chat_mutes: [{ channel_id: "c1", reason: "Spam" }],
          },
        },
        mute: { isPending: false, mutateAsync: vi.fn(async () => undefined) },
        unmute: { isPending: false, mutateAsync: unmuteAsync },
        toasts,
      }),
    );

    expect(result.current.canUnmute).toBe(true);
    expect(result.current.currentLine).toBe(
      CHAT_MUTE_COPY.mutedIn("general", "Spam"),
    );

    act(() => result.current.setScope("everywhere"));
    expect(result.current.canUnmute).toBe(false);
    expect(result.current.currentLine).toBeNull();

    act(() => result.current.setScope("channel"));
    act(() => result.current.unmuteMember());

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(unmuteAsync).toHaveBeenCalledWith({
      memberId: "mem-sam",
      channelId: "c1",
    });
    expect(toasts.say).toHaveBeenCalledWith(
      CHAT_MUTE_COPY.undone("Sam", "general"),
    );
  });

  it("blocks mute and unmute when viewer_can_mute is false and guards close while pending", () => {
    const onClose = vi.fn();
    const muteAsync = vi.fn(async () => undefined);
    const unmuteAsync = vi.fn(async () => undefined);

    const { result } = renderHook(() =>
      useMuteForm({
        target: generalTarget,
        onClose,
        profile: {
          data: {
            id: "mem-sam",
            viewer_can_mute: false,
            chat_mutes: [{ channel_id: "c1", reason: null }],
          },
        },
        mute: { isPending: true, mutateAsync: muteAsync },
        unmute: { isPending: false, mutateAsync: unmuteAsync },
        toasts: makeToasts(),
      }),
    );

    expect(result.current.outOfReach).toBe(true);
    expect(result.current.unmet).toBe(CHAT_MUTE_COPY.outOfReachWord);
    expect(result.current.canUnmute).toBe(false);

    act(() => {
      result.current.submit();
      result.current.unmuteMember();
      result.current.close();
    });
    expect(muteAsync).not.toHaveBeenCalled();
    expect(unmuteAsync).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("useBlockForm", () => {
  const targetInDir: BlockTarget = { ...SAM, inDirectory: true };
  const targetHidden: BlockTarget = { ...SAM, inDirectory: false };

  it("builds platform-specific copy with settingsPlace and inDirectory", () => {
    const { result: web } = renderHook(() =>
      useBlockForm({
        target: targetInDir,
        onClose: vi.fn(),
        settingsPlace: "from your profile",
        block: { isPending: false, mutate: vi.fn() },
        toasts: makeToasts(),
      }),
    );
    expect(web.current.title).toBe(blockConfirmTitle("Sam"));
    expect(web.current.line).toBe(blockConfirmBody(true, "from your profile"));

    const { result: mobile } = renderHook(() =>
      useBlockForm({
        target: targetHidden,
        onClose: vi.fn(),
        settingsPlace: "in Settings",
        block: { isPending: false, mutate: vi.fn() },
        toasts: makeToasts(),
      }),
    );
    expect(mobile.current.line).toBe(blockConfirmBody(false, "in Settings"));
  });

  it("closes and shows success toast when block succeeds", () => {
    const order: string[] = [];
    const onClose = vi.fn(() => order.push("close"));
    const toasts = {
      say: vi.fn(() => order.push("toast")),
      sayFailed: vi.fn(),
    };
    const mutate = vi.fn(
      (_id: string, opts?: { onSuccess?: () => void }) => opts?.onSuccess?.(),
    );

    const { result } = renderHook(() =>
      useBlockForm({
        target: targetInDir,
        onClose,
        settingsPlace: "from your profile",
        block: { isPending: false, mutate },
        toasts,
      }),
    );

    act(() => result.current.confirm());
    expect(mutate).toHaveBeenCalledWith("u-sam", expect.any(Object));
    expect(toasts.say).toHaveBeenCalledWith(blockedLine("Sam"));
    expect(order).toEqual(["close", "toast"]);
  });

  it("invokes onNotAMember and shows not-a-member toast on 404", () => {
    const onClose = vi.fn();
    const onNotAMember = vi.fn();
    const toasts = makeToasts();
    const mutate = vi.fn(
      (_id: string, opts?: { onError?: (error: unknown) => void }) =>
        opts?.onError?.({ status: 404, message: "Member not found" }),
    );

    const { result } = renderHook(() =>
      useBlockForm({
        target: targetInDir,
        onClose,
        onNotAMember,
        settingsPlace: "in Settings",
        block: { isPending: false, mutate },
        toasts,
      }),
    );

    act(() => result.current.confirm());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onNotAMember).toHaveBeenCalledWith("u-sam");
    expect(toasts.sayFailed).toHaveBeenCalledWith(
      blockFailedTitle("Sam"),
      BLOCK_NOT_A_MEMBER_BODY,
    );
  });

  it("shows generic failure toast without calling onNotAMember on other errors", () => {
    const onClose = vi.fn();
    const onNotAMember = vi.fn();
    const toasts = makeToasts();
    const mutate = vi.fn(
      (_id: string, opts?: { onError?: (error: unknown) => void }) =>
        opts?.onError?.({ status: 500, message: "Boom" }),
    );

    const { result } = renderHook(() =>
      useBlockForm({
        target: targetInDir,
        onClose,
        onNotAMember,
        settingsPlace: "in Settings",
        block: { isPending: false, mutate },
        toasts,
      }),
    );

    act(() => result.current.confirm());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onNotAMember).not.toHaveBeenCalled();
    expect(toasts.sayFailed).toHaveBeenCalledWith(
      blockFailedTitle("Sam"),
      BLOCK_FAILURE_BODY,
    );
  });
});
