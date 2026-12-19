import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./button";
import { HoverWord, HoverWords } from "./hover-word";

afterEach(cleanup);

/** Inside the window's provider, as on a screen: the word comes at 400 ms. */
function drawn(ui: ReactNode) {
  return render(<HoverWords>{ui}</HoverWords>);
}

const REASON = "Add a title first";

/**
 * A greyed main action gives its reason to everyone (frapp-ui.md § Button,
 * principle 13; #6678): on a press as well as on hover and focus, and to a
 * screen reader, once, whether or not the word is showing.
 */
describe("a greyed main action", () => {
  it("keeps its reason showing through a press, and does nothing else", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    drawn(
      <Button variant="main" unmet={REASON} onClick={onClick}>
        Create event
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Create event" });
    await user.hover(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(REASON);
    // Held down: the press used to close the word it was asking about.
    await user.pointer({ keys: "[MouseLeft>]", target: button });
    expect(screen.getByRole("tooltip")).toHaveTextContent(REASON);
    await user.pointer({ keys: "[/MouseLeft]", target: button });
    expect(screen.getByRole("tooltip")).toHaveTextContent(REASON);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("shows its reason on a tap, where there is no hover", async () => {
    const onClick = vi.fn();
    drawn(
      <Button variant="main" unmet={REASON} onClick={onClick}>
        Create event
      </Button>,
    );
    // Safari on a phone or tablet sends a tap as a bare click: no hover,
    // and no focus on a button. Only the click can show the word there.
    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(REASON);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is described by its reason, once, whether or not the word shows", async () => {
    const user = userEvent.setup();
    drawn(
      <Button variant="main" unmet={REASON}>
        Create event
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Create event" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(button).toHaveAccessibleDescription(REASON);
    expect(button).toHaveAttribute("aria-disabled", "true");
    // The copy that describes it while the word is away is never drawn.
    expect(screen.getByText(REASON)).not.toBeVisible();
    await user.tab();
    expect(await screen.findByRole("tooltip")).toBeInTheDocument();
    expect(button).toHaveAccessibleDescription(REASON);
  });

  it("keeps a description its screen gives it in place of the reason", () => {
    drawn(
      <>
        <p id="create-help">Add a title first. Members see it in Events.</p>
        <Button variant="main" unmet={REASON} aria-describedby="create-help">
          Create event
        </Button>
      </>,
    );
    expect(
      screen.getByRole("button", { name: "Create event" }),
    ).toHaveAccessibleDescription(
      "Add a title first. Members see it in Events.",
    );
    // No second, unused copy of the reason.
    expect(screen.queryByText(REASON)).not.toBeInTheDocument();
  });

  it("once met, has no description, and a press does its work", async () => {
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
            unmet={title ? null : REASON}
            onClick={onClick}
          >
            Create event
          </Button>
        </>
      );
    }
    drawn(<Form />);
    await user.click(screen.getByRole("button", { name: "Create event" }));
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

  it("met and then unmet again, waits to be asked before showing the new reason", async () => {
    function Create({ unmet }: { unmet: string | null }) {
      return (
        <Button variant="main" unmet={unmet}>
          Create event
        </Button>
      );
    }
    const { rerender } = drawn(<Create unmet={REASON} />);
    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    expect(await screen.findByRole("tooltip")).toBeInTheDocument();
    rerender(
      <HoverWords>
        <Create unmet={null} />
      </HoverWords>,
    );
    rerender(
      <HoverWords>
        <Create unmet="Pick a date first" />
      </HoverWords>,
    );
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("a pending button says nothing on a press and takes no second press", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    drawn(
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

/**
 * A reason that comes or goes leaves the same button in place, so one that
 * has keyboard focus keeps it (#6830): the task card's Start, Done and
 * Reopen take their reason from a hold that can clear while the chapter
 * loads, under a person resting on them.
 */
describe("a greyable button whose reason comes or goes", () => {
  function Create({ unmet }: { unmet: string | null }) {
    return (
      <HoverWords>
        <Button variant="main" unmet={unmet} onClick={onCreate}>
          Create event
        </Button>
      </HoverWords>
    );
  }
  const onCreate = vi.fn();

  it("stays the same button, with focus, when a reason arrives", () => {
    const { rerender } = render(<Create unmet={null} />);
    const button = screen.getByRole("button", { name: "Create event" });
    button.focus();
    rerender(<Create unmet={REASON} />);
    const greyed = screen.getByRole("button", { name: "Create event" });
    expect(greyed).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(greyed).toHaveAttribute("aria-disabled", "true");
    expect(greyed).toHaveAccessibleDescription(REASON);
  });

  it("stays the same button, with focus, when its reason clears", async () => {
    onCreate.mockClear();
    const { rerender } = render(<Create unmet={REASON} />);
    const button = screen.getByRole("button", { name: "Create event" });
    button.focus();
    rerender(<Create unmet={null} />);
    const met = screen.getByRole("button", { name: "Create event" });
    expect(met).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(met).not.toHaveAttribute("aria-disabled");
    await userEvent.setup().click(met);
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it("met, shows no word on hover or focus", async () => {
    const user = userEvent.setup();
    render(<Create unmet={null} />);
    const button = screen.getByRole("button", { name: "Create event" });
    await user.hover(button);
    await user.tab();
    expect(document.activeElement).toBe(button);
    // Past the word's 400 ms, so a word that was coming would be here.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(button).not.toHaveAccessibleDescription();
  });

  it("met, doesn't close another word that is showing", async () => {
    render(
      <HoverWords>
        <Button variant="main" unmet={REASON}>
          Create event
        </Button>
        <Button unmet={null}>Save draft</Button>
      </HoverWords>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(REASON);
    // A met button opened an empty tooltip on focus, and an opening tooltip
    // closes every other one in the window.
    act(() => screen.getByRole("button", { name: "Save draft" }).focus());
    expect(screen.getByRole("tooltip")).toHaveTextContent(REASON);
  });

  it("a word left open when it cleared doesn't come back on its own", async () => {
    const user = userEvent.setup();
    function Send({ reason }: { reason: string | null }) {
      return (
        <HoverWords>
          <HoverWord word={reason} steady>
            <button type="button">Send</button>
          </HoverWord>
          <p>the conversation</p>
        </HoverWords>
      );
    }
    const { rerender } = render(<Send reason="Nothing to send" />);
    await user.hover(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("tooltip")).toBeInTheDocument();
    rerender(<Send reason={null} />);
    await user.unhover(screen.getByRole("button", { name: "Send" }));
    await user.hover(screen.getByText("the conversation"));
    rerender(<Send reason="Nothing to send" />);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("a button that is never greyed carries no tooltip", () => {
    drawn(<Button>Cancel</Button>);
    // A tooltip's trigger marks its state; a bare button has none.
    expect(screen.getByRole("button", { name: "Cancel" })).not.toHaveAttribute(
      "data-state",
    );
  });
});

describe("a quiet button held back", () => {
  it("keeps its words readable, faint rather than off (#6924)", () => {
    drawn(
      <Button variant="quiet" pending>
        Resend
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Resend" });
    // It keeps the quiet fill (#8315): its faint words set it apart.
    expect(button).toHaveClass("fr:text-text-faint", "fr:bg-fill-control");
    expect(button).not.toHaveClass("fr:text-text-off");
  });
});
