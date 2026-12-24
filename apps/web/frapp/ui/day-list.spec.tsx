import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TimeRow } from "./day-list";

/**
 * An event row on now or starting soon is outlined, with no words on
 * screen (Paul, 2026-12-14: "indicators over words"); a screen reader hears
 * what the outline means.
 */
describe("TimeRow's outline", () => {
  it("draws on now as a green outline and wash, said only to a screen reader", () => {
    render(
      <TimeRow
        time="8:00 PM"
        title="Cabinet"
        href="/events?event=e1"
        outline="live"
        outlineWord="on now"
      />,
    );
    const link = screen.getByRole("link", { name: "Cabinet, on now" });
    const row = link.closest(".fr\\:ring-ok-edge");
    expect(row?.className).toContain("fr:bg-ok-wash");
    expect(screen.getByText(", on now").className).toContain("fr:sr-only");
  });

  it("draws starting soon as a plain outline", () => {
    render(
      <TimeRow
        time="8:00 PM"
        title="Cabinet"
        href="/events?event=e1"
        outline="soon"
        outlineWord="starting soon"
      />,
    );
    const link = screen.getByRole("link", { name: "Cabinet, starting soon" });
    expect(link.closest(".fr\\:ring-line-strong")).not.toBeNull();
  });

  // The time's column is left out in a phone's window (#9000).
  it("puts the time before a meta line that doesn't say it", () => {
    render(
      <>
        <TimeRow
          time="7:00 PM"
          title="Chapter"
          meta="Minutes posted"
          timeInMeta={false}
        />
        <TimeRow time="8:00 PM" title="Study" meta="8:00 – 9:00 PM" />
      </>,
    );
    const inMeta = screen.getByText("7:00 PM ·", { exact: false });
    expect(inMeta.className).toContain("fr:max-rail:inline");
    expect(screen.queryByText("8:00 PM ·", { exact: false })).toBeNull();
  });

  it("draws neither on a row that is not on or near", () => {
    const { container } = render(
      <TimeRow time="8:00 PM" title="Cabinet" href="/events?event=e1" />,
    );
    expect(container.innerHTML).not.toContain("fr:ring-");
    expect(screen.getByRole("link", { name: "Cabinet" })).toBeTruthy();
  });
});
