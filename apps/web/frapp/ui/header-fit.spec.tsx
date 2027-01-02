import { cleanup, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { size } from "@repo/theme/tokens";
import { Button } from "@repo/ui/web/button";
import {
  laidOut,
  metaLineCrowded,
  searchSqueezed,
  titleCrowded,
  wordsCut,
} from "./header-fit";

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

describe("a header's search", () => {
  it("is squeezed once it has less room than a title is given at least", () => {
    const count = { words: 47, room: 47 };
    expect(searchSqueezed(line({ count, search: 0 }))).toBe(true);
    expect(
      searchSqueezed(line({ count, search: size.paneTitleFloor - 1 })),
    ).toBe(true);
    expect(searchSqueezed(line({ count, search: size.paneTitleFloor }))).toBe(
      false,
    );
    expect(searchSqueezed(line({ count }))).toBe(false);
  });
});

describe("a header's actions", () => {
  const answers = (words: number, room: number) => {
    const { container } = render(
      <div>
        <Button label="Decline" />
        <Button label="Accept" />
      </div>,
    );
    const label = screen.getByText("Accept");
    Object.defineProperty(label, "scrollWidth", { value: words });
    Object.defineProperty(label, "clientWidth", { value: room });
    return container.querySelector("div")!;
  };

  it("are short of room once one cuts its words, unless they are only heard", () => {
    expect(wordsCut(answers(52, 31))).toBe(true);
    cleanup();
    expect(wordsCut(answers(52, 52))).toBe(false);
    cleanup();
    expect(wordsCut(answers(52, 1))).toBe(false);
    expect(wordsCut(null)).toBe(false);
  });
});

describe("a header out of sight", () => {
  it("is not laid out, so nothing in it is read as short of room", () => {
    const { container } = render(<header />);
    const header = container.querySelector("header")!;
    expect(laidOut(header)).toBe(false);
    Object.defineProperty(header, "clientWidth", { value: 1134 });
    expect(laidOut(header)).toBe(true);
    expect(laidOut(null)).toBe(false);
  });
});

describe("a page's name", () => {
  const name = (words: number, room: number, heard = false) => {
    const { container } = render(
      <header>
        <div>
          <h1>A name</h1>
        </div>
      </header>,
    );
    const heading = container.querySelector("h1")!;
    Object.defineProperty(heading, "scrollWidth", { value: words });
    Object.defineProperty(heading, "clientWidth", { value: heard ? 1 : room });
    return container.querySelector("div")!;
  };

  it("is crowded as soon as it is cut, unless it is only heard", () => {
    expect(titleCrowded(name(200, 150))).toBe(true);
    expect(titleCrowded(name(150, 150))).toBe(false);
    expect(titleCrowded(name(200, 150, true))).toBe(false);
  });

  it("is crowded though the word beside it leaves their box its room", () => {
    const box = name(110, 90);
    Object.defineProperty(box, "clientWidth", { value: 150 });
    expect(titleCrowded(box)).toBe(true);
  });
});
