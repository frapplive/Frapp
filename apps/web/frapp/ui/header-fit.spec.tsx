import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { size } from "@repo/theme/tokens";
import { metaLineCrowded } from "./header-fit";

/** A header's meta line laid out: jsdom lays nothing out, so its widths are said. */
function line({
  count,
  search,
}: {
  count: { words: number; room: number };
  search?: number;
}): HTMLElement {
  const { container } = render(
    <header>
      <div>
        <p>62 open</p>
      </div>
      {search === undefined ? null : <input role="searchbox" />}
    </header>,
  );
  const say = (node: Element | null, name: string, value: number) => {
    if (node) Object.defineProperty(node, name, { value });
  };
  say(container.querySelector("p"), "scrollWidth", count.words);
  say(container.querySelector("p"), "clientWidth", count.room);
  say(container.querySelector("input"), "clientWidth", search ?? 0);
  return container.querySelector("div")!;
}

describe("a header's meta line", () => {
  const whole = { words: 47, room: 47 };

  it("is crowded once its count is cut", () => {
    expect(metaLineCrowded(line({ count: { words: 47, room: 30 } }))).toBe(
      true,
    );
    expect(metaLineCrowded(line({ count: whole }))).toBe(false);
  });

  it("is crowded once the search beside it has no room for its words", () => {
    expect(
      metaLineCrowded(line({ count: whole, search: size.paneTitleFloor - 1 })),
    ).toBe(true);
    expect(
      metaLineCrowded(line({ count: whole, search: size.paneTitleFloor })),
    ).toBe(false);
  });
});
