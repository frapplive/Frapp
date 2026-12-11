import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { composerAnatomy, size } from "@repo/theme/tokens";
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
