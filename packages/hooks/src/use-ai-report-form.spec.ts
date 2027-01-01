/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_REPORT_COPY } from "@repo/validation";
import { useAiReportForm, type AiReportFormProps } from "./use-ai-report-form";

/** Report this, for web's dialog and the phone's sheet. */
const mutateAsync = vi.fn();
const onClose = vi.fn();
const onReported = vi.fn();
const toast = vi.fn();
const errorToast = vi.fn();
const open = (
  props: Partial<AiReportFormProps> = {},
  policy: Parameters<typeof useAiReportForm>[0]["policy"] = {
    data: { keeps_text: true },
    isError: false,
  },
) =>
  renderHook(() =>
    useAiReportForm({
      askId: "ask-1",
      receipt: "sealed",
      initialReason: "wrong",
      onClose,
      onReported,
      policy,
      report: { mutateAsync },
      toast,
      errorToast,
      ...props,
    }),
  );
const held = () => {
  let answer!: (value: unknown) => void;
  let refuse!: (error: unknown) => void;
  const write = new Promise((resolve, reject) => {
    answer = resolve;
    refuse = reject;
  });
  return { write, answer, refuse };
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useAiReportForm", () => {
  it("sends one report however fast Send is pressed (#9466)", async () => {
    const { write, answer } = held();
    mutateAsync.mockReturnValue(write);
    const { result } = open();
    act(() => result.current.setNote("The date is wrong"));
    act(() => {
      result.current.send();
      result.current.send();
    });
    expect(mutateAsync).toHaveBeenCalledExactlyOnceWith({
      subject: "ask_answer",
      subjectId: "ask-1",
      reason: "wrong",
      note: "The date is wrong",
      receipt: "sealed",
    });
    expect(result.current.sending).toBe(true);
    expect(result.current.waiting).toBe(true);
    await act(async () => answer({ already_reported: false }));
    expect(toast.mock.lastCall![0].line).toContain(AI_REPORT_COPY.sent_title);
    expect(onReported).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("waits for a reason", () => {
    const { result } = open({ initialReason: null });
    expect(result.current.unmet).toBe(AI_REPORT_COPY.reasonNeeded);
    act(() => result.current.send());
    expect(mutateAsync).not.toHaveBeenCalled();
    act(() => result.current.setReason("wrong"));
    expect(result.current.unmet).toBeNull();
    expect(result.current.changed).toBe(true);
  });

  it("waits until the server has said what goes with it", () => {
    const { result } = open({}, { isError: false });
    expect(result.current.attached).toBeNull();
    expect(result.current.waiting).toBe(true);
    expect(result.current.sending).toBe(false);
    act(() => result.current.send());
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("says one that was already in", async () => {
    mutateAsync.mockResolvedValue({ already_reported: true });
    const { result } = open();
    await act(async () => result.current.send());
    expect(toast.mock.lastCall![0].line).toContain(
      AI_REPORT_COPY.already_title,
    );
    expect(onReported).toHaveBeenCalledOnce();
  });

  it("stays open on a failure, with what was typed", async () => {
    mutateAsync.mockRejectedValueOnce(
      Object.assign(new Error("old"), { code: "ai.report.too_old" }),
    );
    const { result } = open();
    act(() => result.current.setNote("The date is wrong"));
    await act(async () => result.current.send());
    expect(result.current.failure?.line).toBe(AI_REPORT_COPY.too_old);
    expect(result.current.note).toBe("The date is wrong");
    expect(onClose).not.toHaveBeenCalled();
    expect(errorToast).not.toHaveBeenCalled();
  });

  it("left while it sends, it closes nothing opened since, and still says how it went", async () => {
    const filed = held();
    mutateAsync.mockReturnValueOnce(filed.write);
    const first = open();
    act(() => first.result.current.send());
    first.unmount();
    await act(async () => filed.answer({ already_reported: false }));
    expect(toast).toHaveBeenCalledOnce();
    expect(onReported).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();

    const lost = held();
    mutateAsync.mockReturnValueOnce(lost.write);
    const second = open();
    act(() => second.result.current.send());
    second.unmount();
    await act(async () => lost.refuse(new TypeError("Failed to fetch")));
    expect(errorToast.mock.lastCall![0].line).toContain(AI_REPORT_COPY.failed);
  });
});
