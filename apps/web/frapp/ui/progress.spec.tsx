import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProgressBar } from "./progress";

const part = (container: HTMLElement, name: string) =>
  container.querySelector<HTMLElement>(`[data-part="${name}"]`);

describe("ProgressBar", () => {
  it("fills to its share, and no further than either end", () => {
    const fill = (share: number) =>
      (
        part(render(<ProgressBar share={share} />).container, "progress-bar")!
          .firstElementChild as HTMLElement
      ).style.width;
    expect([fill(-1), fill(0.25), fill(3)]).toEqual(["0%", "25%", "100%"]);
  });

  it("ticks the point it has to reach, with its words, only when given one (#7674)", () => {
    const { container, rerender } = render(<ProgressBar share={0.4} />);
    expect(part(container, "progress-mark")).toBeNull();
    rerender(
      <ProgressBar share={0.4} mark={{ share: 0.5, label: "Quorum 24" }} />,
    );
    expect(part(container, "progress-mark")!.style.left).toBe("50%");
    expect(container).toHaveTextContent("Quorum 24");
  });
});
