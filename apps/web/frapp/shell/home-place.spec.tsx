import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HomePlacesProvider,
  useKeptHomePlaces,
  type HomeHeights,
} from "@repo/hooks/home-places";
import {
  KEPT_HOME_PART,
  KeptShellContextProvider,
  keptShellFrom,
} from "@repo/hooks/kept-shell";
import type { ReadsState } from "@repo/hooks/first-try";
import { HomePlace } from "./home-place";

afterEach(() => vi.restoreAllMocks());

function Places({
  keep,
  state,
  asLoaded,
  children,
}: {
  keep: (heights: HomeHeights) => void;
  state: ReadsState;
  asLoaded?: boolean;
  children?: string;
}) {
  return (
    <HomePlacesProvider value={useKeptHomePlaces(keep)}>
      <HomePlace part="now" state={state} asLoaded={asLoaded}>
        {children ?? null}
      </HomePlace>
    </HomePlacesProvider>
  );
}

const lastVisit = (home: HomeHeights | undefined) =>
  keptShellFrom((part) => (part === KEPT_HOME_PART ? home : undefined), null);

describe("HomePlace (#7607)", () => {
  it("is as tall as last time while its reads are out, and lets go once they are in", () => {
    const kept = lastVisit({ now: 87 });
    const at = (state: ReadsState, section?: string) => (
      <KeptShellContextProvider value={kept}>
        <Places keep={vi.fn()} state={state}>
          {section}
        </Places>
      </KeptShellContextProvider>
    );
    const { container, rerender } = render(at("coming"));
    const place = container.firstElementChild as HTMLElement;
    expect(place.style.minHeight).toBe("87px");
    expect(place.childElementCount).toBe(1);

    rerender(at("in", "Chapter meeting"));
    expect(place.style.minHeight).toBe("");
    expect(place).toHaveTextContent("Chapter meeting");

    // A read that failed holds nothing open.
    rerender(at("missing"));
    expect(place.style.minHeight).toBe("");
    expect(place).toBeEmptyDOMElement();
  });

  it("draws nothing where nothing was last time", () => {
    const { container } = render(
      <KeptShellContextProvider value={lastVisit({ now: 0 })}>
        <Places keep={vi.fn()} state="coming" />
      </KeptShellContextProvider>,
    );
    expect(container.firstElementChild).toBeEmptyDOMElement();
  });

  it("keeps the height it settled at, but not one the member unfolded", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(64);
    const keep = vi.fn();
    const { rerender } = render(<Places keep={keep} state="coming" />);
    expect(keep).not.toHaveBeenCalled();
    rerender(
      <Places keep={keep} state="in" asLoaded={false}>
        Chapter meeting
      </Places>,
    );
    expect(keep).not.toHaveBeenCalled();
    rerender(
      <Places keep={keep} state="in">
        Chapter meeting
      </Places>,
    );
    expect(keep).toHaveBeenCalledExactlyOnceWith({ now: 64 });
  });
});
