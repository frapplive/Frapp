import { act, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useElementWidth } from "./element-width";

/** What a header folds by: a width its own padding can't change (#8802). */
let report: (entries: unknown[]) => void = () => {};
const measured = (outer: number, padding: number) =>
  act(() =>
    report([
      {
        contentRect: { width: outer - padding },
        borderBoxSize: [{ inlineSize: outer }],
      },
    ]),
  );

let draws = 0;
function Box({ box }: { box?: "border" }) {
  const { ref, width } = useElementWidth<HTMLDivElement>(box);
  useEffect(() => {
    draws += 1;
  });
  return (
    <div ref={ref} data-testid="box">
      {width}
    </div>
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("an element's width", () => {
  const draw = (box?: "border") => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(next: typeof report) {
          report = next;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<Box box={box} />);
    return screen.getByTestId("box");
  };

  it("is the room inside its padding", () => {
    const box = draw();
    measured(514, 44);
    expect(box).toHaveTextContent("470");
  });

  it("is what it was while the element is out of sight", () => {
    const box = draw();
    measured(1068, 0);
    measured(0, 0);
    expect(box).toHaveTextContent("1068");
  });

  it("is drawn again once it is back in sight, and not while nothing changed", () => {
    draw();
    measured(1068, 0);
    const before = draws;
    measured(1068, 0);
    expect(draws).toBe(before);
    measured(0, 0);
    measured(1068, 0);
    expect(draws).toBe(before + 1);
  });

  it("keeps still by its border while its padding changes", () => {
    const box = draw("border");
    measured(514, 44);
    expect(box).toHaveTextContent("514");
    measured(514, 24);
    expect(box).toHaveTextContent("514");
  });
});
