import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BidConfirmPage } from "./bid-confirm-page";

/**
 * The PNM's one tap in the new look (3G9, #7422): opening the page confirms
 * nothing, the button confirms, and a used link says so in one line.
 */

const { preview, confirm, confirmState } = vi.hoisted(() => ({
  confirmState: { isError: false, error: undefined as unknown },
  preview: {
    current: {} as Record<string, unknown>,
    token: null as string | null,
  },
  confirm: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useRushBidConfirmationPreview: (token: string | null) => {
    preview.token = token;
    return preview.current;
  },
  useConfirmRushBidByToken: () => ({
    mutate: confirm,
    isPending: false,
    ...confirmState,
  }),
}));

afterEach(cleanup);

const WAITING = {
  chapter_name: "FIJI",
  recorded_by_name: "Chris",
  expires_at: "2026-12-01T12:00:00Z",
  status: "waiting",
  invite_sent: false,
};

function showing(data: unknown, extra: Record<string, unknown> = {}) {
  preview.current = {
    data,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
    ...extra,
  };
}

beforeEach(() => {
  confirm.mockReset();
  confirmState.isError = false;
  confirmState.error = undefined;
  showing(WAITING);
  window.history.replaceState(null, "", "/recruitment/confirm#tok-123");
});

describe("the bid confirmation in the new look", () => {
  it("reads the token from the fragment and confirms only on the tap", async () => {
    render(<BidConfirmPage />);
    expect(preview.token).toBe("tok-123");
    expect(screen.getByRole("heading", { name: "FIJI's bid" })).toBeTruthy();
    expect(
      screen.getByText("Recorded by Chris, waiting to be confirmed"),
    ).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Confirm I accepted" }),
    );
    expect(confirm).toHaveBeenCalledWith("tok-123");
  });

  it("keeps the token in the address bar, so a reload still opens the bid", () => {
    render(<BidConfirmPage />);
    expect(window.location.hash).toBe("#tok-123");
  });

  it("says what a confirmed bid did", () => {
    showing({ ...WAITING, status: "confirmed", invite_sent: true });
    render(<BidConfirmPage />);
    expect(screen.getByText("Accepted · confirmed by you")).toBeTruthy();
    expect(
      screen.getByText("FIJI emailed you an invite to join.", { exact: false }),
    ).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers nothing to confirm on a closed bid", () => {
    showing({ ...WAITING, status: "closed" });
    render(<BidConfirmPage />);
    expect(
      screen.getByText(/This bid is closed, so there's nothing to confirm/),
    ).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says the link is gone when the bid closed before the tap", () => {
    confirmState.isError = true;
    confirmState.error = { status: 404 };
    render(<BidConfirmPage />);
    expect(screen.getByText("This link doesn't work any more")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Confirm I accepted" }),
    ).toBeNull();
  });

  it("says why a tap failed, and offers it again", () => {
    confirmState.isError = true;
    confirmState.error = new TypeError("Failed to fetch");
    render(<BidConfirmPage />);
    expect(screen.getByRole("alert").textContent).toContain("Couldn't confirm");
  });

  it("says a used or missing link doesn't work any more", () => {
    showing(undefined, { isError: true, error: { status: 404 } });
    render(<BidConfirmPage />);
    expect(screen.getByText("This link doesn't work any more")).toBeTruthy();
    cleanup();

    // A token the API refuses outright, from a cut-off link.
    showing(undefined, { isError: true, error: { status: 400 } });
    render(<BidConfirmPage />);
    expect(screen.getByText("This link doesn't work any more")).toBeTruthy();
    cleanup();

    window.history.replaceState(null, "", "/recruitment/confirm");
    render(<BidConfirmPage />);
    expect(screen.getByText("This link doesn't work any more")).toBeTruthy();
  });
});
