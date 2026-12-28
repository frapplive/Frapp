import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  keepsText: true,
  report: vi.fn<(input: object) => Promise<{ already_reported: boolean }>>(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useAiReportPolicy: () => ({
    data: { keeps_text: state.keepsText },
    isError: false,
  }),
  useReportAi: () => ({ mutateAsync: state.report, isPending: false }),
}));

import { ReportAnswerDialog } from "./report-answer-dialog";

function open(receipt: string | null, onClose = vi.fn(), onReported = vi.fn()) {
  render(
    <ReportAnswerDialog
      askId="ask-1"
      receipt={receipt}
      initialReason="wrong"
      onClose={onClose}
      onReported={onReported}
    />,
  );
  return { onClose, onReported };
}

/** Report this, for an Ask answer: what is sent is said before Send. */
describe("ReportAnswerDialog", () => {
  beforeEach(() => {
    state.keepsText = true;
    state.report.mockReset();
    toast.mockReset();
  });

  it("says the answer goes with it, encrypted, when it came with its receipt", () => {
    open("sealed");
    expect(
      screen.getByText(/Sent with your report, encrypted/),
    ).toBeInTheDocument();
  });

  it("says only the reason and note go, for an answer with no receipt or a server that keeps no text", () => {
    open(null);
    expect(
      screen.getByText(/Only your reason and note are sent/),
    ).toBeInTheDocument();
  });

  it("sends on the reason it opened with, says so, and closes", async () => {
    state.report.mockResolvedValue({ already_reported: false });
    const { onClose, onReported } = open("sealed");
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect(state.report).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "ask_answer",
        subjectId: "ask-1",
        reason: "wrong",
        receipt: "sealed",
      }),
    );
    expect(toast).toHaveBeenCalled();
    expect(onReported).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("reports a suggested task by its id, its text kept with no receipt (3B7)", async () => {
    state.report.mockResolvedValue({ already_reported: false });
    render(
      <ReportAnswerDialog
        askId="s-1"
        subject="ai_suggestion"
        receipt={null}
        initialReason="wrong"
        onClose={vi.fn()}
        onReported={vi.fn()}
      />,
    );
    expect(screen.getByText("Report this suggestion")).toBeInTheDocument();
    // A suggestion's text is the server's own: no receipt needed to keep it.
    expect(
      screen.getByText(/Sent with your report, encrypted/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect(state.report).toHaveBeenCalledWith(
      expect.objectContaining({ subject: "ai_suggestion", subjectId: "s-1" }),
    );
  });

  it("says an answer is too old to report, by the server's code", async () => {
    state.report.mockRejectedValue(
      Object.assign(new Error("old"), { code: "ai.report.too_old" }),
    );
    const { onClose } = open("sealed");
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("This answer is too old to report."),
        }),
      ),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on Escape when untouched and asks before discarding a typed note", async () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <ReportAnswerDialog
        askId="ask-1"
        receipt="sealed"
        initialReason="wrong"
        onClose={onClose}
        onReported={vi.fn()}
      />,
    );
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();

    onClose.mockReset();
    open("sealed", onClose);
    await userEvent.type(screen.getByRole("textbox"), "Wrong date");
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });
});
