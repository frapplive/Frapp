import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LinkButton } from "@repo/ui/web/link-button";

describe("LinkButton", () => {
  it("greyed with a reason, says it when pressed and does nothing (#7674)", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(
      <LinkButton
        label="Start a vote"
        unmet="Nobody is Bid ready"
        onClick={onClick}
      />,
    );
    const link = screen.getByRole("button", { name: "Start a vote" });
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).toHaveAccessibleDescription("Nobody is Bid ready");
    await user.click(link);
    expect(onClick).not.toHaveBeenCalled();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Nobody is Bid ready",
    );

    rerender(
      <LinkButton label="Start a vote" unmet={null} onClick={onClick} />,
    );
    await user.click(screen.getByRole("button", { name: "Start a vote" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
