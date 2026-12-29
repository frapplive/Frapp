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

  // Where each stands in the browser: tests/visual/settings-fit.spec.ts.
  it("stands the side beside what there is, with no first or with no rest", () => {
    const grid = (parts: Partial<Parameters<typeof TwoColumns>[0]>) =>
      render(<TwoColumns first={null} side={<p>side</p>} {...parts} />)
        .container.firstElementChild!.firstElementChild!;
    for (const parts of [{ first: <p>first</p> }, { rest: <p>rest</p> }]) {
      expect(grid(parts)).toHaveClass("fr:@two-up:grid-cols-2");
      expect(grid(parts).children[1]).toHaveClass("fr:@two-up:col-start-2");
    }
    expect(grid({})).not.toHaveClass("fr:@two-up:grid-cols-2");
    expect(grid({}).children[1]).not.toHaveClass("fr:@two-up:col-start-2");
  });
});
