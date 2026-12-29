// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TwoColumns } from "./two-columns";

/** The part of the page a text is in. */
const partOf = (text: string) => screen.getByText(text).parentElement!;

describe("TwoColumns", () => {
  it("reads first, side, rest, which is one column's order", () => {
    const { container } = render(
      <TwoColumns first={<p>first</p>} side={<p>side</p>} rest={<p>rest</p>} />,
    );
    expect(
      [...container.querySelectorAll("p")].map((p) => p.textContent),
    ).toEqual(["first", "side", "rest"]);
  });

  it("holds the columns while the first is read, with nothing under it", () => {
    const parts = {
      first: <p>first</p>,
      side: <p>side</p>,
      rest: <p>rest</p>,
    };
    const { rerender } = render(<TwoColumns {...parts} coming />);
    // Beside it in two columns, and not drawn under it in one.
    expect(partOf("side")).toHaveClass("fr:@max-two-up:hidden");
    expect(screen.queryByText("rest")).toBeNull();
    rerender(<TwoColumns {...parts} />);
    expect(partOf("side")).not.toHaveClass("fr:@max-two-up:hidden");
    expect(screen.getByText("rest")).toBeInTheDocument();
  });

  // The layout's own rules ask what each part drew, so they are held in the
  // browser: tests/visual/settings-fit.spec.ts. This is what they ask.
  it("leaves a part empty when what it was given draws nothing", () => {
    const Nothing = () => null;
    const { container } = render(
      <TwoColumns
        first={
          <>
            <Nothing />
          </>
        }
        side={<p>side</p>}
      />,
    );
    const [first, side, ...others] =
      container.firstElementChild!.firstElementChild!.children;
    expect(first).toBeEmptyDOMElement();
    expect(side).toHaveTextContent("side");
    expect(others).toEqual([]);
  });
});
