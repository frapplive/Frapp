import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Chip } from "./chip";
import { REACH_CLASS } from "./focus";

afterEach(cleanup);

/**
 * A picked chip's X is drawn one symbol big and answers a press across a
 * control's size (#6674). jsdom lays nothing out, so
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

  it("takes the tree's reach, and answers a pointer across the smallest control", () => {
    const all = classes(drawn());
    // The box is the button's `::before`, centred on it (#6940).
    expect(all).toEqual(
      expect.arrayContaining([
        ...REACH_CLASS.split(" "),
        "fr:before:size-control-small",
      ]),
    );
    // Nothing paints it: no fill, edge or shadow on the box.
    expect(
      all.filter((name) => /before:(bg|border|shadow|ring)/.test(name)),
    ).toEqual([]);
  });

  it("answers a finger across the touch size", () => {
    expect(classes(drawn())).toContain("fr:pointer-coarse:before:size-touch");
  });

  it("the toggling chip takes the reach too", () => {
    render(
      <Chip onPress={vi.fn()} pressed={false}>
        Mine
      </Chip>,
    );
    expect(classes(screen.getByRole("button", { name: "Mine" }))).toEqual(
      expect.arrayContaining(REACH_CLASS.split(" ")),
    );
  });

  it("still takes the value away", () => {
    const onRemove = vi.fn();
    fireEvent.click(drawn(onRemove));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

describe("an offered chip", () => {
  it("is the pill it is once picked, and says what a press does", () => {
    const onPress = vi.fn();
    render(
      <Chip onPress={onPress} offer="Add">
        Alumni 62
      </Chip>,
    );
    const chip = screen.getByRole("button", { name: "Alumni 62 Add" });
    expect(chip).toHaveClass("fr:rounded-full", "fr:bg-fill-control");
    expect(screen.getByText("Add")).toHaveClass("fr:text-accent-text");
    fireEvent.click(chip);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("a pill's long name", () => {
  it("is cut to the row, and its count and press are not", () => {
    render(
      <Chip onPress={vi.fn()} offer="Invite" count={62}>
        Alumni and friends of the chapter
      </Chip>,
    );
    const name = screen.getByText("Alumni and friends of the chapter");
    expect(name).toHaveClass("fr:min-w-0", "fr:truncate");
    expect(name.parentElement).toHaveClass("fr:max-w-full");
    for (const kept of ["62", "Invite"]) {
      expect(screen.getByText(kept)).toHaveClass("fr:shrink-0");
    }
    expect(
      screen.getByRole("button", {
        name: "Alumni and friends of the chapter 62 Invite",
      }),
    ).toBeTruthy();
  });

  it("is the same pill, with no X, where it can't be taken away", () => {
    render(<Chip fixed>Anyone in the chapter</Chip>);
    expect(screen.getByText("Anyone in the chapter").parentElement).toHaveClass(
      "fr:rounded-full",
      "fr:bg-fill-control",
    );
    expect(screen.queryByRole("button")).toBeNull();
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
    const wrong = screen.getByText("bad@").parentElement;
    const fine = screen.getByText("ok@example.edu").parentElement;
    expect(wrong).toHaveClass("fr:text-bad", "fr:border-bad");
    expect(fine).not.toHaveClass("fr:text-bad");
  });
});
