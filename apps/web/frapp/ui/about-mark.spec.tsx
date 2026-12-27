import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AboutMark } from "./about-mark";
import { HoverWords } from "./hover-word";

afterEach(cleanup);

const draw = (mark: React.ReactElement) => {
  render(<HoverWords>{mark}</HoverWords>);
  return screen.getByRole("button");
};

describe("a fact as a small mark", () => {
  it("is named by its words, whichever mark it is", () => {
    const mark = draw(<AboutMark mark="lock" word="Set by your chapter" />);
    expect(mark).toHaveAccessibleName("Set by your chapter");
    expect(mark.querySelector("[data-symbol=lock]")).not.toBeNull();
  });

  it("is drawn larger and plainer beside a page's own name than beside a value", () => {
    const word = "Only people in exec";
    const value = draw(<AboutMark mark="lock" word={word} />);
    expect(value).toHaveClass("fr:text-text-faint");
    expect(value.querySelector("svg")).toHaveClass(
      "ui-symbol-frame--size-small",
    );
    cleanup();
    const title = draw(<AboutMark mark="lock" beside="title" word={word} />);
    expect(title).toHaveClass("fr:text-text-muted");
    expect(title).not.toHaveClass("fr:text-text-faint");
    expect(title.querySelector("svg")).toHaveClass(
      "ui-symbol-frame--size-regular",
    );
    expect(title.querySelector("svg")).not.toHaveClass(
      "ui-symbol-frame--size-small",
    );
  });
});
