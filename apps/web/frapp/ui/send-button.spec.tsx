import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HoverWords } from "@repo/ui/web/hover-word";
import { SendButton } from "@repo/ui/web/send-button";

afterEach(cleanup);

/**
 * A grey Send gives its reason on a tap as well as on hover and focus
 * (#6972), as a greyed `Button` does (`button.spec.tsx`).
 */
describe("a grey Send", () => {
  it("shows its reason on a tap, where there is no hover", async () => {
    const onClick = vi.fn();
    render(
      <HoverWords>
        <SendButton
          label="Send"
          ready={false}
          why="Nothing to send yet"
          onClick={onClick}
        />
      </HoverWords>,
    );
    // Safari on a phone or tablet sends a tap as a bare click: no hover,
    // and no focus on a button. Only the click can show the word there.
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Nothing to send yet",
    );
    // Its owner still hears the press, to say more if it wants.
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("doesn't say the reason twice when it already shows over the box", () => {
    render(
      <HoverWords>
        <SendButton
          label="Send"
          ready={false}
          why="Nothing to send yet"
          whyShown
          onClick={() => undefined}
        />
      </HoverWords>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
