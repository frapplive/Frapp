import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  REPORT_DETAILS_LABEL,
  REPORT_FORM_PROMPT,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
  REPORT_SENT_BODY,
} from "@repo/chat-core/report-copy";
import { BETWEEN_WORDS } from "@repo/validation";
import { ReportDialog } from "./report-dialog";

const page = vi.hoisted(() => ({
  toast: vi.fn(),
  /** Who the API says reads the report. */
  to: "officers",
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useReportMessage: () => ({
    mutate: (_input: unknown, on: { onSuccess: (sent: unknown) => void }) =>
      on.onSuccess({ report: { to: page.to }, alreadyReported: false }),
    isPending: false,
  }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(page.toast),
}));

afterEach(cleanup);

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
    page.toast.mockClear();
    render(<ReportDialog messageId="m1" onClose={vi.fn()} />);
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
    expect(page.toast.mock.calls[0]?.[0]?.line).toContain(line);
  });
});
