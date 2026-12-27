import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyEmailsButton } from "./copy-emails-button";
import { PaneHeaderFoldContext } from "@repo/ui/web/pane-fold";

afterEach(cleanup);

const emails = (text: string) => ({
  text,
  count: 1,
  hidden: 0,
  missing: 0,
  off: 0,
  coming: false,
});

describe("Copy emails", () => {
  it("says Copied for the list it copied, not the next one shown", async () => {
    const { rerender } = render(
      <CopyEmailsButton emails={emails("ana@example.com")} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Copy emails" }));
    expect(
      await screen.findByRole("button", { name: "Copied" }),
    ).toBeInTheDocument();
    rerender(<CopyEmailsButton emails={emails("ben@example.com")} />);
    expect(
      screen.getByRole("button", { name: "Copy emails" }),
    ).toBeInTheDocument();
  });

  it("is its symbol alone in a tight header", async () => {
    render(
      <PaneHeaderFoldContext value="tight">
        <CopyEmailsButton emails={emails("ana@example.com")} />
      </PaneHeaderFoldContext>,
    );
    const button = screen.getByRole("button", { name: "Copy emails" });
    expect(button).toHaveTextContent("");
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText");
    await user.click(button);
    expect(write).toHaveBeenCalledWith("ana@example.com");
  });
});
