import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Chip } from "./chip";

afterEach(cleanup);

/**
 * A picked chip's X is drawn one symbol big and answers a press across a
 * control's size (review checklist P7.5; #6674). jsdom lays nothing out, so
 * this reads the classes that make the reach; the sizes behind them are
 * tokens (`--spacing-control-small`, `--spacing-touch`).
 */
describe("a picked chip's remove button", () => {
  const drawn = (onRemove = vi.fn()) => {
    render(
      <Chip onRemove={onRemove} removeLabel="Remove Jordan Ellis">
        Jordan Ellis
      </Chip>,
    );
    return screen.getByRole("button", { name: "Remove Jordan Ellis" });
  };
  const classes = (node: HTMLElement) => node.className.split(/\s+/);

  it("is still drawn one symbol big", () => {
    expect(classes(drawn())).toContain("fr:size-icon");
  });

  it("answers a pointer across the smallest control, through a box of its own that draws nothing", () => {
    const all = classes(drawn());
    // The box is the button's `::before`, centred on it up and down.
    expect(all).toEqual(
      expect.arrayContaining([
        "fr:relative",
        "fr:before:absolute",
        "fr:before:top-1/2",
        "fr:before:-translate-y-1/2",
        "fr:before:size-control-small",
      ]),
    );
    // Nothing paints it: no fill, edge or shadow on the box.
    expect(
      all.filter((name) => /before:(bg|border|shadow|ring)/.test(name)),
    ).toEqual([]);
  });

  it("ends at the chip's own edge, so it takes no press meant for what is beside the chip", () => {
    const remove = drawn();
    // The box's right edge is the chip's padding edge: out by the chip's
    // own right padding, and it grows from there back over the words.
    expect(classes(remove)).toContain("fr:before:-right-1");
    expect(classes(remove.parentElement!)).toContain("fr:pr-1");
    expect(
      classes(remove).filter((name) => /before:(-?left|-?inset)/.test(name)),
    ).toEqual([]);
  });

  it("answers a finger across the touch size", () => {
    expect(classes(drawn())).toContain("fr:pointer-coarse:before:size-touch");
  });

  it("still takes the value away", () => {
    const onRemove = vi.fn();
    fireEvent.click(drawn(onRemove));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

describe("a picked chip whose value is wrong", () => {
  it("is drawn red, edge and words, where a plain one is not", () => {
    render(
      <>
        <Chip onRemove={() => {}} removeLabel="Remove bad@" wrong>
          bad@
        </Chip>
        <Chip onRemove={() => {}} removeLabel="Remove ok@example.edu">
          ok@example.edu
        </Chip>
      </>,
    );
    const wrong = screen.getByText("bad@");
    const fine = screen.getByText("ok@example.edu");
    expect(wrong).toHaveClass("fr:text-bad", "fr:border-bad");
    expect(fine).not.toHaveClass("fr:text-bad");
  });
});
