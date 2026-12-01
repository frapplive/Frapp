/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";
import type { EventRow } from "@/lib/events/select";

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useRequiredOfViewer: () => () => false,
  // The chapter's types as `EventHueProvider` resolves them: one teal type.
  useEventHue: () => (id: string | null | undefined) =>
    id === "type-teal" ? "#3DD6C4" : "#5CC8F0",
}));

import { EventRowFlat } from "./event-rows";

const NOW = new Date(2026, 10, 5, 14, 0);

const BASE: EventRow = {
  id: "evt-1",
  name: "Formal",
  location: null,
  start_time: new Date(2026, 10, 9, 19).toISOString(),
  end_time: new Date(2026, 10, 9, 21).toISOString(),
  point_value: null,
  check_in_opens_minutes: 10,
  attendance: { others_invited: true },
  recurrence_rule: null,
  parent_event_id: null,
  event_type_id: null,
  timing: "timed",
};

function renderRow(
  event: EventRow,
  { now = NOW, continuing = false }: { now?: Date; continuing?: boolean } = {},
): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <EventRowFlat
          event={event}
          cadence={null}
          now={now}
          continuing={continuing}
          isFirst
          onPress={() => undefined}
        />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

describe("an event listed under today while it runs past midnight (#5879)", () => {
  // 12:02 AM; the event began at 11:57 PM and runs to 12:57.
  const justAfterMidnight = new Date(2026, 10, 6, 0, 2);
  const overnight = {
    ...BASE,
    start_time: new Date(2026, 10, 5, 23, 57).toISOString(),
    end_time: new Date(2026, 10, 6, 0, 57).toISOString(),
  };

  it("says since when and until when, as web's row does", () => {
    const tree = renderRow(overnight, {
      now: justAfterMidnight,
      continuing: true,
    });
    expect(screenText(tree)).toContain("Started yesterday · until 12:57 AM");
    act(() => tree.unmount());
  });

  it("reads its plain times on the day it started", () => {
    const tree = renderRow(overnight, { now: justAfterMidnight });
    expect(screenText(tree)).not.toContain("Started");
    act(() => tree.unmount());
  });
});

describe("an event's row under its day (#6098)", () => {
  it("says an all-day event is all day, never its stored midnight", () => {
    const tree = renderRow({
      ...BASE,
      // The saver's midnights, five hours west of UTC.
      start_time: "2026-11-09T05:00:00.000Z",
      end_time: "2026-11-10T05:00:00.000Z",
      timing: "all_day",
      start_date: "2026-11-09",
      end_date: null,
    });
    expect(screenText(tree)).toContain("All day");
    expect(screenText(tree)).not.toContain("12:00");
    act(() => tree.unmount());
  });

  it("says a time-TBD event's time is TBD, with no points to earn", () => {
    const tree = renderRow({
      ...BASE,
      point_value: 10,
      timing: "time_tbd",
      start_date: "2026-11-09",
      end_date: null,
    });
    expect(screenText(tree)).toContain("Time TBD");
    expect(screenText(tree)).not.toContain("10 points");
    act(() => tree.unmount());
  });

  it("carries a Tentative chip, and says it to a screen reader", () => {
    const tree = renderRow({ ...BASE, is_tentative: true });
    expect(screenText(tree)).toContain("Tentative");
    expect(
      tree.root.findAll(
        (node) => node.props.accessibilityLabel === "Open Formal, tentative",
      ),
    ).not.toHaveLength(0);
    act(() => tree.unmount());
  });

  it("reads a timed event start to end, with no chip", () => {
    const tree = renderRow({ ...BASE, point_value: 10 });
    expect(screenText(tree)).toContain("10 points");
    expect(screenText(tree)).not.toContain("Tentative");
    expect(screenText(tree)).toMatch(/7:00/);
    act(() => tree.unmount());
  });
});

describe("an event row's lead tile (#5311)", () => {
  const tileOf = (tree: ReactTestRenderer) =>
    tree.root.find((node) => node.props.testID === "event-lead-tile");

  it("wears its event type's hue", () => {
    const tree = renderRow({ ...BASE, event_type_id: "type-teal" });
    expect(tileOf(tree).props.hue).toBe("#3DD6C4");
  });

  it("wears sky with no type", () => {
    const tree = renderRow(BASE);
    expect(tileOf(tree).props.hue).toBe("#5CC8F0");
  });
});

describe("the Now pill on a Calendar row (#5781)", () => {
  it("wears it while the event is on, as web's row does", () => {
    const tree = renderRow({
      ...BASE,
      start_time: new Date(2026, 10, 5, 13, 30).toISOString(),
      end_time: new Date(2026, 10, 5, 15, 0).toISOString(),
    });
    expect(tree.root.findAllByProps({ testID: "event-now-pill" })).toHaveLength(
      1,
    );
    expect(screenText(tree)).toMatch(/Now · until 3(:00)? PM/);
    // A screen reader hears it too: the row's label carries the pill.
    const row = tree.root.findAll(
      (node) =>
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("Open Formal"),
    )[0];
    expect(row?.props.accessibilityLabel).toMatch(/Now · until 3(:00)? PM/);
    act(() => tree.unmount());
  });

  it("never says Ended, and shows nothing before it starts", () => {
    for (const [start, end] of [
      [new Date(2026, 10, 5, 11), new Date(2026, 10, 5, 12)],
      [new Date(2026, 10, 9, 19), new Date(2026, 10, 9, 21)],
    ] as const) {
      const tree = renderRow({
        ...BASE,
        start_time: start.toISOString(),
        end_time: end.toISOString(),
      });
      expect(
        tree.root.findAllByProps({ testID: "event-now-pill" }),
      ).toHaveLength(0);
      expect(screenText(tree)).not.toContain("Ended");
      act(() => tree.unmount());
    }
  });
});
