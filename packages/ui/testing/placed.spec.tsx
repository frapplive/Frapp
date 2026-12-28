import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { PlayMark } from "../src/play-mark/play-mark.web";
import { draw } from "./parts";

const over = (className?: string) =>
  draw("div" as never, { className, children: createElement(PlayMark) });

describe("a mark laid over a picture", () => {
  it("is refused where the picture isn't placed", () => {
    expect(() => over()).toThrow("Nothing holds");
  });

  it("is let be over one that is, or on its own", () => {
    expect(() => over("fr:relative")).not.toThrow();
    expect(() => over("ui-face-frame")).not.toThrow();
    expect(() => draw(PlayMark, {})).not.toThrow();
  });
});
