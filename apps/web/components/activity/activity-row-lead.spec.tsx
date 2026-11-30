import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ActivityRow } from "@repo/hooks/activity-rows";

// The chapter's types as `EventHueProvider` resolves them: one teal type.
vi.mock("@repo/hooks/use-event-types", () => ({
  useEventHue: () => (id: string | null | undefined) =>
    id === "type-teal" ? "#3DD6C4" : "#5CC8F0",
}));

const { ActivityRowLead } = await import("./activity-row-lead");

const row = (fields: Record<string, unknown>) =>
  ({ faceId: null, dateBlock: null, ...fields }) as unknown as ActivityRow;

describe("ActivityRowLead's hue (#5311)", () => {
  it("draws an event's date block in its type's hue", () => {
    render(
      <ActivityRowLead
        row={row({
          kind: "event",
          glyph: "event",
          event: { event_type_id: "type-teal" },
          dateBlock: { month: "DEC", day: "9" },
        })}
      />,
    );
    expect(screen.getByTestId("activity-date-block")).toHaveAttribute(
      "data-hue",
      "#3DD6C4",
    );
  });

  it("draws a task's glyph tile green and leaves a link neutral", () => {
    const { container, rerender } = render(
      <ActivityRowLead row={row({ kind: "task", glyph: "task" })} />,
    );
    expect(container.querySelector('[data-glyph="task"]')).toHaveAttribute(
      "data-hue",
      "#6FD08C",
    );
    rerender(<ActivityRowLead row={row({ kind: "link", glyph: "link" })} />);
    expect(container.querySelector('[data-glyph="link"]')).not.toHaveAttribute(
      "data-hue",
    );
  });
});
