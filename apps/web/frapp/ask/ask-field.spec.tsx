import { cleanup, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ASK_COPY } from "@repo/validation";
import { AskField } from "./ask-field";

afterEach(cleanup);

/** A field with nothing attached. */
const NO_ATTACHMENTS = {
  chips: [],
  full: false,
  has: () => false,
  add: () => undefined,
  remove: () => undefined,
  sent: () => undefined,
};

/** The classes from the field's words up to the page. */
function classesAround(): string[] {
  const classes: string[] = [];
  for (
    let node: HTMLElement | null = screen.getByPlaceholderText(
      ASK_COPY.placeholder,
    );
    node;
    node = node.parentElement
  ) {
    classes.push(node.className);
  }
  return classes;
}

// #7560: Ask's one-row box grows with its words as the composer does, so it
// keeps one line's pill but stops its corner there instead of stretching into
// a capsule.
describe("Ask's field", () => {
  const draw = (tall: boolean) =>
    render(
      <AskField
        field={createRef()}
        value=""
        onChange={() => undefined}
        onSend={() => undefined}
        unmet={null}
        tall={tall}
        attach={NO_ATTACHMENTS}
        attachKinds={[]}
      />,
    );

  it("takes the composer's corner in its one-row box", () => {
    draw(false);
    const classes = classesAround();
    expect(classes.some((name) => name.includes("fr:rounded-composer"))).toBe(
      true,
    );
    expect(classes.some((name) => name.includes("fr:rounded-field"))).toBe(
      false,
    );
  });

  it("keeps a group's corner in the start view's tall box", () => {
    draw(true);
    expect(
      classesAround().some((name) => name.includes("fr:rounded-group")),
    ).toBe(true);
  });

  // #7599: Send is concentric with the box, in both layouts, so it is one
  // shape wherever it is drawn.
  it.each([false, true])(
    "draws Send with the composer's Send corner (tall: %s)",
    (tall) => {
      draw(tall);
      const send = screen.getByRole("button", { name: ASK_COPY.send });
      expect(send.className).toContain("fr:rounded-send");
      expect(send.className).not.toContain("fr:rounded-button");
    },
  );

  // #7739: one muted line under the box says answers can be wrong, in both
  // layouts, centred and after the box, not inside it.
  it.each([false, true])(
    "says under the box that it can make mistakes (tall: %s)",
    (tall) => {
      draw(tall);
      const line = screen.getByText(ASK_COPY.disclaimer);
      expect(line.className).toContain("fr:text-text-muted");
      expect(line.className).toContain("fr:text-center");
      expect(line.className).toContain("fr:text-meta");
      const box = screen
        .getByPlaceholderText(ASK_COPY.placeholder)
        .closest("div.fr\\:border");
      expect(box?.contains(line)).toBe(false);
      expect(box?.nextElementSibling).toBe(line);
    },
  );
});
