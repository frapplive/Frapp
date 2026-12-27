import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { composerAnatomy, size } from "@repo/theme/tokens";
import { HoverWords } from "@repo/ui/web/hover-word";
import { SendButton } from "./send-button";

afterEach(cleanup);

/** A colour token's utility suffix, as `frapp-css.ts` names its variable. */
const kebab = (name: string) =>
  name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/**
 * Web's Send against the composer's anatomy (#7626): the classes it draws
 * with are the anatomy's colours and size, so it can't drift from the
 * phone's `ui/send-button.tsx`, which reads the same values.
 */
describe("Send on web", () => {
  const draw = (blocked: boolean, glyph?: "send" | "save") =>
    render(
      <SendButton
        label="Send"
        blocked={blocked}
        reason={blocked ? "Nothing to send yet" : null}
        reasonId="why"
        glyph={glyph}
        onClick={() => undefined}
      />,
    );

  it("is a control across, filled with the anatomy's ready colours", () => {
    expect(composerAnatomy.control).toBe(size.control);
    draw(false);
    const button = screen.getByRole("button", { name: "Send" });
    expect(button.className).toContain("fr:size-control");
    expect(button.className).toContain(
      `fr:bg-${kebab(composerAnatomy.send.fill)}`,
    );
    expect(button.className).toContain(
      `fr:text-${kebab(composerAnatomy.send.on)}`,
    );
    expect(button.className).toContain(
      `fr:hover:bg-${kebab(composerAnatomy.send.fillHover)}`,
    );
    expect(button.className).toContain(
      `fr:rounded-${composerAnatomy.sendCorner}`,
    );
    expect(button).toHaveAttribute("data-glyph", composerAnatomy.glyph.send);
  });

  it("is grey in the anatomy's off colours, and a check while it saves", () => {
    draw(true, "save");
    const button = screen.getByRole("button", { name: "Send" });
    expect(button.className).toContain(
      `fr:bg-${kebab(composerAnatomy.send.fillOff)}`,
    );
    expect(button.className).toContain(
      `fr:text-${kebab(composerAnatomy.send.onOff)}`,
    );
    expect(button).toHaveAttribute("data-glyph", composerAnatomy.glyph.save);
  });
});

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
          blocked
          reason="Nothing to send yet"
          reasonId="why"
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
          blocked
          reason="Nothing to send yet"
          reasonId="why"
          reasonShown
          onClick={() => undefined}
        />
      </HoverWords>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
