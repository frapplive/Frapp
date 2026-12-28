import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TaskRowModel } from "@repo/hooks/task-page";
import { AskMoreTimeDialog, ReasonDialog } from "./task-dialogs";

vi.mock("@repo/hooks/use-task-extensions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-extensions")>()),
  useRequestTaskExtension: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(vi.fn()),
}));

afterEach(cleanup);

const TASK: TaskRowModel = {
  id: "t1",
  title: "Reserve hall",
  description: null,
  status: "IN_PROGRESS",
  assigneeId: "u1",
  dueAt: "2026-12-25T18:00:00Z",
  completedAt: null,
  points: 0,
  requiresPhoto: false,
  proofStatus: null,
  proofPhotoUrl: null,
  proofSubmittedAt: null,
  proofNote: null,
  rejectionReason: null,
  canClaim: false,
  canComplete: false,
  canApprove: false,
  canEdit: false,
  canDelete: false,
  canRequestExtension: true,
  canReviewExtension: false,
  extensionStatus: null,
  extensionRequestedDueAt: null,
  extensionReason: null,
  extensionCount: 0,
  autoApproveExtensionDays: 2,
  maxExtensions: 3,
} as unknown as TaskRowModel;

describe("task dialogs unsaved guard", () => {
  it("ReasonDialog closes on Escape when untouched and asks before discarding a typed reason", async () => {
    const onOpenChange = vi.fn();
    render(
      <ReasonDialog
        formId="send-back"
        open
        onOpenChange={onOpenChange}
        title="Send it back"
        label="Reason"
        placeholder="Say what needs another look"
        unmet="Add a reason first"
        commit="Send back"
        maxLength={500}
        pending={false}
        onSend={vi.fn(async () => undefined)}
      />,
    );
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);

    onOpenChange.mockReset();
    await userEvent.type(screen.getByRole("textbox"), "Missing receipts");
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });

  it("AskMoreTimeDialog closes on Escape when untouched and asks before discarding a typed reason", async () => {
    const onOpenChange = vi.fn();
    render(
      <AskMoreTimeDialog
        task={TASK}
        now={new Date("2026-12-20T12:00:00Z")}
        open
        onOpenChange={onOpenChange}
      />,
    );
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);

    onOpenChange.mockReset();
    await userEvent.type(screen.getByRole("textbox"), "Waiting on vendor");
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });

  it("AskMoreTimeDialog asks before discarding when only the due date moved", async () => {
    const onOpenChange = vi.fn();
    render(
      <AskMoreTimeDialog
        task={TASK}
        now={new Date("2026-12-20T12:00:00Z")}
        open
        onOpenChange={onOpenChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /New due/ }));
    await userEvent.click(
      screen.getByRole("gridcell", { name: /December 28/ }),
    );
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });
});
