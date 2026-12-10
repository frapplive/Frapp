import { cleanup, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ASK_COPY } from "@repo/validation";
import { AskField } from "./ask-field";

afterEach(cleanup);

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
});
