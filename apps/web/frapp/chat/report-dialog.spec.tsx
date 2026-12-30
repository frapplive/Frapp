import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  REPORT_CONVERSATION_ALREADY_BODY,
  REPORT_DETAILS_LABEL,
  REPORT_FAILED_TITLE,
  REPORT_FORM_PROMPT,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
  REPORT_SENT_BODY,
} from "@repo/chat-core/report-copy";
import { BETWEEN_WORDS } from "@repo/validation";
import { ReportConversationDialog, ReportDialog } from "./report-dialog";

const page = vi.hoisted(() => ({
  toast: vi.fn(),
  /** Who the API says reads the report. */
  to: "officers",
  sendConversation: vi.fn(),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useReportMessage: () => ({
    mutate: (_input: unknown, on: { onSuccess: (sent: unknown) => void }) =>
      on.onSuccess({ report: { to: page.to }, alreadyReported: false }),
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useReportConversation: () => ({
    mutate: page.sendConversation,
    isPending: false,
  }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(page.toast),
}));

afterEach(() => {
  cleanup();
  page.toast.mockClear();
  page.sendConversation.mockReset();
});

const sendForFirstReason = async () => {
  await userEvent.click(
    screen.getByRole("button", { name: new RegExp(REPORT_FORM_PROMPT) }),
  );
  await userEvent.click(
    await screen.findByRole("option", {
      name: REPORT_REASON_OPTIONS[0]!.label,
    }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: REPORT_SEND_LABEL }),
  );
};

describe("ReportDialog", () => {
  it("closes on Escape when untouched and asks before discarding typed details", async () => {
    const onClose = vi.fn();
    render(<ReportDialog messageId="m1" onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    onClose.mockReset();
    await userEvent.type(
      screen.getByRole("textbox", { name: REPORT_DETAILS_LABEL }),
      "Spam link",
    );
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["officers", REPORT_SENT_BODY],
    ["frapp", BETWEEN_WORDS.reportSent],
  ])("says who reads it: %s", async (to, line) => {
    page.to = to;
    render(<ReportDialog messageId="m1" onClose={vi.fn()} />);
    await sendForFirstReason();
    expect(page.toast.mock.calls[0]?.[0]?.line).toContain(line);
  });
});

describe("ReportConversationDialog", () => {
  const send = async () => {
    const onClose = vi.fn();
    render(<ReportConversationDialog channelId="d-kai" onClose={onClose} />);
    await sendForFirstReason();
    return onClose;
  };
  const said = () => page.toast.mock.calls[0]?.[0]?.line as string;

  it("says what goes with it, and sends the conversation whole", async () => {
    page.sendConversation.mockImplementation((_input, on) =>
      on.onSuccess({ alreadyReported: false }),
    );
    const onClose = await send();
    expect(page.sendConversation.mock.calls[0]![0]).toEqual({
      channelId: "d-kai",
      reason: REPORT_REASON_OPTIONS[0]!.reason,
      details: "",
    });
    expect(said()).toContain(BETWEEN_WORDS.reportSent);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("shows its line before anything is sent", () => {
    render(<ReportConversationDialog channelId="d-kai" onClose={vi.fn()} />);
    expect(
      screen.getByRole("dialog", { name: BETWEEN_WORDS.reportConversation }),
    ).toHaveTextContent(BETWEEN_WORDS.reportLine);
  });

  it("says the first report still stands, and claims no second", async () => {
    page.sendConversation.mockImplementation((_input, on) =>
      on.onSuccess({ alreadyReported: true }),
    );
    await send();
    expect(said()).toContain(REPORT_CONVERSATION_ALREADY_BODY);
    expect(said()).not.toContain(BETWEEN_WORDS.reportSent);
  });

  it("stays open, and says why, when it didn't go", async () => {
    page.sendConversation.mockImplementation((_input, on) =>
      on.onError({ statusCode: 500 }),
    );
    const onClose = await send();
    expect(said()).toContain(REPORT_FAILED_TITLE);
    expect(onClose).not.toHaveBeenCalled();
  });
});
