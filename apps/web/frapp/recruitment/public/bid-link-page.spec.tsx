import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import BidPage from "../../../app/(frapp)/(public)/bid/page";
import ConfirmPage from "../../../app/(frapp)/(public)/recruitment/confirm/page";

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

it.each([
  ["/bid", BidPage],
  ["/recruitment/confirm", ConfirmPage],
])(
  "%s says to ask the chapter, and sends the link's token nowhere",
  (at, Page) => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    window.history.replaceState(null, "", `${at}#a-bid-token`);
    render(<Page />);
    expect(
      screen.getByRole("heading", { name: "Ask the chapter about your bid" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Bids don't go through Frapp anymore."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  },
);
