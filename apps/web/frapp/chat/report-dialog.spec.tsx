import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { REPORT_DETAILS_LABEL } from "@repo/chat-core/report-copy";
import { ReportDialog } from "./report-dialog";

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useReportMessage: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(vi.fn()),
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
});
