/** @vitest-environment jsdom */
import { useMutation } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  BLOCK_FAILURE_BODY,
  BLOCK_NOT_A_MEMBER_BODY,
  BLOCK_CONFIRM_BODY,
  blockConfirmTitle,
  blockedLine,
  blockFailedTitle,
} from "@repo/chat-core/block-copy";
import {
  REPORT_ALREADY_BODY,
  REPORT_ALREADY_TITLE,
  REPORT_FAILED_TITLE,
  REPORT_REASON_NEEDED,
  REPORT_REASON_OPTIONS,
  REPORT_SENT_TITLE,
  reportSentBody,
} from "@repo/chat-core/report-copy";
import { CHAT_MUTE_COPY } from "@repo/chat-core/chat-mute";
import { CHAT_TIMEOUT_COPY } from "@repo/chat-core/chat-timeout";
import {
  BETWEEN_WORDS,
  CHAT_TIMEOUT_DURATIONS,
  toastLine,
} from "@repo/validation";
import {
  REPORT_REASON_CHOICES,
  TIMEOUT_DURATION_CHOICES,
  useBlockForm,
  useMessageReport,
  useMuteForm,
  useOutsideReport,
  useReportForm,
  useTimeOutForm,
  type ModerationTarget,
  type MuteTarget,
} from "./moderation-forms";
import { createHookWrapper } from "./test-utils";

const SAM: ModerationTarget = { userId: "u-sam", name: "Sam" };
const ALEX: ModerationTarget = { userId: "u-alex", name: "Alex" };
const NOW = new Date("2026-12-10T12:00:00Z");
const ACTIVE_UNTIL = "2026-12-10T13:00:00Z";

function makeToasts() {
  return { say: vi.fn(), sayFailed: vi.fn() };
}

describe("TIMEOUT_DURATION_CHOICES", () => {
  it("maps every validation timeout duration key and label", () => {
    expect(TIMEOUT_DURATION_CHOICES).toEqual(
      CHAT_TIMEOUT_DURATIONS.map((d) => ({ value: d.key, label: d.label })),
    );
  });
});

describe("useTimeOutForm", () => {
  it("submits timeout with chosen duration, closes, and toasts", async () => {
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
    expect(result.current.allowed).toBe(true);
    expect(result.current.outOfReach).toBe(false);

    act(() => {
      result.current.setDuration("1d");
    });
    expect(result.current.changed).toBe(true);

    act(() => {
      result.current.submit();
    });

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({
      memberId: "mem-sam",
      duration: "1d",
    });
    expect(toasts.say).toHaveBeenCalledWith(CHAT_TIMEOUT_COPY.done("Sam"));
  });

  it("resets duration and failure when the target changes", async () => {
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
      result.current.submit();
    });
    await waitFor(() =>
      expect(result.current.failure?.line).toBe(
        "Couldn't time them out. Server refused.",
      ),
    );

    rerender({ target: ALEX });
    expect(result.current.duration).toBe("1h");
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
    expect(result.current.running).toMatch(/^Timed out, .* left$/);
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
          },
        },
        now: NOW,
        timeOut: {
          isPending: false,
          mutateAsync: vi.fn(async () => undefined),
        },
        lift: { isPending: false, mutateAsync: liftAsync },
        toasts,
      }),
    );

    expect(result.current.canLift).toBe(true);
    expect(result.current.running).toMatch(/^Timed out, .* left$/);

    act(() => {
      result.current.liftTimeout();
    });
    await waitFor(() =>
      expect(result.current.failure?.line).toBe(
        "Couldn't lift the timeout. Rank changed.",
      ),
    );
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

  it("resets scope and failure when the composite user+channel key changes", async () => {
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
      result.current.submit();
    });
    await waitFor(() =>
      expect(result.current.failure?.line).toBe(CHAT_MUTE_COPY.failed),
    );
    expect(result.current.changed).toBe(true);

    rerender({ target: announcementsTarget });
    expect(result.current.scope).toBe("channel");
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
            chat_mutes: [{ channel_id: "c1" }],
          },
        },
        mute: { isPending: false, mutateAsync: vi.fn(async () => undefined) },
        unmute: { isPending: false, mutateAsync: unmuteAsync },
        toasts,
      }),
    );

    expect(result.current.canUnmute).toBe(true);
    expect(result.current.currentLine).toBe(CHAT_MUTE_COPY.mutedIn("general"));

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
            chat_mutes: [{ channel_id: "c1" }],
          },
        },
        mute: { isPending: true, mutateAsync: muteAsync },
        unmute: { isPending: false, mutateAsync: unmuteAsync },
        toasts: makeToasts(),
      }),
    );

    expect(result.current.allowed).toBe(false);
    expect(result.current.outOfReach).toBe(true);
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

/** What `mutateAsync` was given to run while its component is there. */
type On = { onSuccess?: () => void; onError?: () => void };
/** A block that is answered: `on` runs as it is, and the promise settles. */
const answers = (error?: unknown) =>
  vi.fn(async (_id: string, on?: On) => {
    if (error === undefined) return on?.onSuccess?.();
    on?.onError?.();
    throw error;
  });

describe("useBlockForm", () => {
  it("asks about the member by name", () => {
    const { result } = renderHook(() =>
      useBlockForm({
        target: SAM,
        onClose: vi.fn(),
        block: { isPending: false, mutateAsync: answers() },
        toasts: makeToasts(),
      }),
    );
    expect(result.current.title).toBe(blockConfirmTitle("Sam"));
    expect(result.current.line).toBe(BLOCK_CONFIRM_BODY);
  });

  it("closes and shows success toast when block succeeds", async () => {
    const order: string[] = [];
    const onClose = vi.fn(() => order.push("close"));
    const toasts = {
      say: vi.fn(() => order.push("toast")),
      sayFailed: vi.fn(),
    };
    const mutateAsync = answers();

    const { result } = renderHook(() =>
      useBlockForm({
        target: SAM,
        onClose,
        block: { isPending: false, mutateAsync },
        toasts,
      }),
    );

    await act(async () => result.current.confirm());
    expect(mutateAsync).toHaveBeenCalledWith("u-sam", expect.any(Object));
    expect(toasts.say).toHaveBeenCalledWith(blockedLine("Sam"));
    expect(order).toEqual(["close", "toast"]);
  });

  it("invokes onNotAMember and shows not-a-member toast on 404", async () => {
    const onClose = vi.fn();
    const onNotAMember = vi.fn();
    const toasts = makeToasts();
    const mutateAsync = answers({ status: 404, message: "Member not found" });

    const { result } = renderHook(() =>
      useBlockForm({
        target: SAM,
        onClose,
        onNotAMember,
        block: { isPending: false, mutateAsync },
        toasts,
      }),
    );

    await act(async () => result.current.confirm());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onNotAMember).toHaveBeenCalledWith("u-sam");
    expect(toasts.sayFailed).toHaveBeenCalledWith(
      blockFailedTitle("Sam"),
      BLOCK_NOT_A_MEMBER_BODY,
    );
  });

  it("says they aren't in the conversation, not the chapter, between chapters", async () => {
    const toasts = makeToasts();
    const { result } = renderHook(() =>
      useBlockForm({
        target: SAM,
        onClose: vi.fn(),
        met: { channelId: "s-1" },
        block: {
          isPending: false,
          mutateAsync: answers({ status: 404, message: "Member not found" }),
        },
        toasts,
      }),
    );

    await act(async () => result.current.confirm());
    expect(toasts.sayFailed).toHaveBeenCalledWith(
      blockFailedTitle("Sam"),
      BETWEEN_WORDS.notHere,
    );
  });

  it("says a request is over, and tells once whoever sent one is blocked", async () => {
    const toasts = makeToasts();
    const onBlocked = vi.fn();
    let block = answers({ status: 404 });
    const { result, rerender } = renderHook(() =>
      useBlockForm({
        target: SAM,
        onClose: vi.fn(),
        met: { requestId: "q-1" },
        onBlocked,
        block: { isPending: false, mutateAsync: block },
        toasts,
      }),
    );

    await act(async () => result.current.confirm());
    expect(toasts.sayFailed).toHaveBeenCalledWith(
      blockFailedTitle("Sam"),
      BETWEEN_WORDS.requestGone,
    );
    expect(onBlocked).not.toHaveBeenCalled();
    block = answers();
    rerender();
    await act(async () => result.current.confirm());
    expect(onBlocked).toHaveBeenCalledOnce();
  });

  it.each([
    ["done", undefined, "say", [blockedLine("Sam")]],
    [
      "not done",
      { status: 500 },
      "sayFailed",
      [blockFailedTitle("Sam"), BLOCK_FAILURE_BODY],
    ],
  ] as const)(
    "says it is %s though the card it was asked from has closed",
    async (_what, error, how, line) => {
      const toasts = makeToasts();
      const onClose = vi.fn();
      let settle!: () => void;
      const sent = new Promise<void>((resolve, reject) => {
        settle = () => (error ? reject(error) : resolve());
      });
      const { result, unmount } = renderHook(
        () => {
          const block = useMutation<void, Error, string>({
            mutationFn: () => sent,
          });
          return useBlockForm({ target: SAM, onClose, block, toasts });
        },
        { wrapper: createHookWrapper({ client: {} }) },
      );
      act(() => result.current.confirm());
      unmount();
      await act(async () => settle());
      expect(toasts[how]).toHaveBeenCalledExactlyOnceWith(...line);
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  it("shows generic failure toast without calling onNotAMember on other errors", async () => {
    const onClose = vi.fn();
    const onNotAMember = vi.fn();
    const toasts = makeToasts();
    const mutateAsync = answers({ status: 500, message: "Boom" });

    const { result } = renderHook(() =>
      useBlockForm({
        target: SAM,
        onClose,
        onNotAMember,
        block: { isPending: false, mutateAsync },
        toasts,
      }),
    );

    await act(async () => result.current.confirm());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onNotAMember).not.toHaveBeenCalled();
    expect(toasts.sayFailed).toHaveBeenCalledWith(
      blockFailedTitle("Sam"),
      BLOCK_FAILURE_BODY,
    );
  });
});

describe("useReportForm", () => {
  const { reason } = REPORT_REASON_OPTIONS[0]!;

  it("waits for a reason, sends it with what was typed, and empties once it closes", () => {
    const onSend = vi.fn();
    const onClose = vi.fn();
    const { result } = renderHook(() => useReportForm({ onSend, onClose }));
    expect(result.current.changed).toBe(false);
    expect(result.current.unmet).toBe(REPORT_REASON_NEEDED);
    act(() => result.current.send());
    expect(onSend).not.toHaveBeenCalled();

    act(() => result.current.setDetails("Spam link"));
    expect(result.current.changed).toBe(true);
    act(() => result.current.setReason(reason));
    expect(result.current.unmet).toBeNull();
    act(() => result.current.send());
    expect(onSend).toHaveBeenCalledWith(
      reason,
      "Spam link",
      expect.any(Function),
    );
    // It hasn't gone yet, so what was written stays.
    expect(result.current.details).toBe("Spam link");

    act(() => onSend.mock.lastCall![2](true));
    expect(onClose).toHaveBeenCalledOnce();
    expect(result.current).toMatchObject({
      reason: null,
      details: "",
      changed: false,
    });
  });

  it("sends one report for a double press, and can try again once that one failed", () => {
    const onSend = vi.fn();
    const onClose = vi.fn();
    const { result } = renderHook(() => useReportForm({ onSend, onClose }));
    act(() => result.current.setReason(reason));
    act(() => {
      result.current.send();
      result.current.send();
    });
    expect(onSend).toHaveBeenCalledOnce();

    act(() => onSend.mock.lastCall![2](false));
    expect(onClose).not.toHaveBeenCalled();
    expect(result.current.reason).toBe(reason);
    act(() => result.current.send());
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  it("offers every reason by its label", () => {
    expect(REPORT_REASON_CHOICES).toEqual(
      REPORT_REASON_OPTIONS.map((each) => ({
        value: each.reason,
        label: each.label,
      })),
    );
  });
});

describe("the reports it sends", () => {
  const { reason } = REPORT_REASON_OPTIONS[0]!;
  const setUp = () => ({
    mutate: vi.fn(),
    toasts: { toast: vi.fn(), errorToast: vi.fn() },
    settle: vi.fn(),
  });

  it("sends a message's, says who reads it, and that a second is not a new one", () => {
    const { mutate, toasts, settle } = setUp();
    const { result } = renderHook(() =>
      useMessageReport({
        messageId: "m1",
        onClose: vi.fn(),
        report: { mutate, isPending: true },
        toasts,
      }),
    );
    expect(result.current).toMatchObject({ open: true, pending: true });
    result.current.onSend(reason, "Spam", settle);
    const [sent, on] = mutate.mock.lastCall!;
    expect(sent).toEqual({ messageId: "m1", reason, details: "Spam" });

    on.onError(new TypeError("Failed to fetch"));
    expect(toasts.errorToast.mock.lastCall![0].line).toContain(
      REPORT_FAILED_TITLE,
    );
    expect(settle.mock.calls).toEqual([[false]]);

    on.onSuccess({ alreadyReported: false, report: { to: "officers" } });
    expect(toasts.toast.mock.lastCall![0]).toEqual({
      line: toastLine(REPORT_SENT_TITLE, reportSentBody("officers")),
      track: "report: sent",
    });
    on.onSuccess({ alreadyReported: true, report: { to: "officers" } });
    expect(toasts.toast.mock.lastCall![0]).toEqual({
      line: toastLine(REPORT_ALREADY_TITLE, REPORT_ALREADY_BODY),
      track: "report: already reported",
    });
    expect(settle.mock.calls).toEqual([[false], [true], [true]]);
  });

  it("sends nothing while the form is shut", () => {
    const { mutate, toasts, settle } = setUp();
    const { result } = renderHook(() =>
      useMessageReport({
        messageId: null,
        onClose: vi.fn(),
        report: { mutate, isPending: false },
        toasts,
      }),
    );
    expect(result.current.open).toBe(false);
    result.current.onSend(reason, "", settle);
    expect(mutate).not.toHaveBeenCalled();
    expect(settle).toHaveBeenCalledWith(false);
  });

  it("sends a request from another chapter, keeping its words as it closes", () => {
    const { mutate, toasts, settle } = setUp();
    const onSent = vi.fn();
    const { result, rerender } = renderHook(
      ({ of }: { of: { requestId: string } | null }) =>
        useOutsideReport({
          of,
          onClose: vi.fn(),
          onSent,
          report: { mutate, isPending: false },
          toasts,
        }),
      {
        initialProps: {
          of: { requestId: "q1" } as { requestId: string } | null,
        },
      },
    );
    expect(result.current).toMatchObject({
      title: BETWEEN_WORDS.reportRequest,
      line: BETWEEN_WORDS.reportRequestLine,
    });
    result.current.onSend(reason, "", settle);
    const [sent, on] = mutate.mock.lastCall!;
    expect(sent).toEqual({ of: { requestId: "q1" }, reason, details: "" });
    on.onError(new TypeError("Failed to fetch"));
    expect(settle.mock.calls).toEqual([[false]]);
    expect(onSent).not.toHaveBeenCalled();
    on.onSuccess({ alreadyReported: false });
    expect(settle.mock.calls).toEqual([[false], [true]]);
    expect(onSent).toHaveBeenCalledOnce();
    // Told apart from a report the chapter's own officers read.
    expect(toasts.toast.mock.lastCall![0].track).toBe("report: outside sent");

    rerender({ of: null });
    expect(result.current).toMatchObject({
      open: false,
      title: BETWEEN_WORDS.reportRequest,
    });
  });
});
