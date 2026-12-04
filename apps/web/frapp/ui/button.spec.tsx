import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./button";

afterEach(cleanup);

/**
 * A greyed main action gives its reason to everyone (frapp-ui.md § Button,
 * principle 13; #6678): on a click as well as on hover and focus, and to a
 * screen reader whether or not the word is showing.
 */
describe("a greyed main action", () => {
  it("keeps its reason showing when clicked, and does nothing else", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button variant="main" unmet="Add a title first" onClick={onClick}>
        Create event
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Create event" });
    await user.hover(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Add a title first",
    );
    // The press used to close the word it was asking about.
    await user.click(button);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Add a title first");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("shows its reason on a tap, where there is no hover", async () => {
    const onClick = vi.fn();
    render(
      <Button variant="main" unmet="Add a title first" onClick={onClick}>
        Create event
      </Button>,
    );
    // Safari on a phone or tablet sends a tap as a bare click: no hover,
    // and no focus on a button. Only the click can show the word there.
    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Add a title first",
    );
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is described by its reason whether or not the word shows", () => {
    render(
      <Button variant="main" unmet="Add a title first">
        Create event
      </Button>,
    );
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Create event" });
    expect(button).toHaveAccessibleDescription("Add a title first");
    expect(button).toHaveAttribute("aria-disabled", "true");
  });

  it("once met, has no description, and a click does its work", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    function Form() {
      const [title, setTitle] = useState("");
      return (
        <>
          <button onClick={() => setTitle("Spring formal")}>
            Type a title
          </button>
          <Button
            variant="main"
            unmet={title ? null : "Add a title first"}
            onClick={onClick}
          >
            Create event
          </Button>
        </>
      );
    }
    render(<Form />);
    const create = screen.getByRole("button", { name: "Create event" });
    await user.click(create);
    expect(await screen.findByRole("tooltip")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Type a title" }));
    await waitFor(() =>
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument(),
    );
    const met = screen.getByRole("button", { name: "Create event" });
    expect(met).not.toHaveAccessibleDescription();
    expect(met).not.toHaveAttribute("aria-disabled");
    await user.click(met);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("a pending button says nothing on a click and takes no second press", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button variant="main" pending onClick={onClick}>
        Saving
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Saving" });
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(button).not.toHaveAccessibleDescription();
  });
});
