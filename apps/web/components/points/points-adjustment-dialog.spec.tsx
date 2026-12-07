import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  useGatedDialog,
  type SubscriptionGate,
} from "@/components/shared/subscription-gate";

/**
 * #2613: Adjust points is a controlled Radix dialog opened from a button's
 * `onClick`, with no `DialogTrigger`. Radix's modal content focuses its
 * trigger on close, so without a hand-back focus fell to `<body>` and a
 * keyboard user restarted at the top of the page.
 */

// The form is tested on its own; here it only needs a way to close.
vi.mock("./points-adjustment-form", () => ({
  PointsAdjustmentForm: ({ onCancel }: { onCancel: () => void }) => (
    <button type="button" onClick={onCancel}>
      Cancel
    </button>
  ),
}));

const { PointsAdjustmentDialog } = await import("./points-adjustment-dialog");

function gateWith(allowed: boolean, notice: HTMLElement | null = null) {
  return {
    allowed,
    isOffline: false,
    isPending: false,
    noticeRef: { current: notice },
    noticeId: "gate-notice",
    state: { allowed },
    controlProps: () => ({ disabled: !allowed }),
  } as unknown as SubscriptionGate;
}

function Ledger({ gate }: { gate: SubscriptionGate }) {
  const adjustDialog = useGatedDialog(gate);
  return (
    <main id="main-content">
      <button type="button" onClick={() => adjustDialog.setOpen(true)}>
        Adjust points
      </button>
      <PointsAdjustmentDialog
        open={adjustDialog.open}
        onOpenChange={adjustDialog.setOpen}
        onCloseAutoFocus={adjustDialog.contentProps.onCloseAutoFocus}
      />
    </main>
  );
}

describe("PointsAdjustmentDialog close focus (#2613)", () => {
  it("returns focus to Adjust points after Escape", async () => {
    const user = userEvent.setup();
    render(<Ledger gate={gateWith(true)} />);
    const opener = screen.getByRole("button", { name: "Adjust points" });
    opener.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("returns focus to Adjust points after Cancel", async () => {
    const user = userEvent.setup();
    render(<Ledger gate={gateWith(true)} />);
    const opener = screen.getByRole("button", { name: "Adjust points" });
    await user.click(opener);
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("leaves focus on the gate's notice when the gate closed the dialog", async () => {
    const user = userEvent.setup();
    const notice = document.createElement("p");
    notice.tabIndex = -1;
    notice.textContent = "This chapter's subscription has lapsed.";
    document.body.append(notice);
    const { rerender } = render(<Ledger gate={gateWith(true, notice)} />);
    await user.click(screen.getByRole("button", { name: "Adjust points" }));
    await screen.findByRole("dialog");
    rerender(<Ledger gate={gateWith(false, notice)} />);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(notice));
    notice.remove();
  });
});
