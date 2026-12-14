/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import {
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

// A purple chapter's accent, deliberately not house gold, so a glyph or time
// that slipped back to the accent or a `gold.*` token would show up in an
// assertion (the strip draws no accent: foundations.md §6).
vi.mock("@/lib/chapter-branding", async () => {
  const { chapterBrandingMock, PURPLE_BRANDING } =
    await import("@/test/chapter-branding");
  return chapterBrandingMock(PURPLE_BRANDING);
});
import { signetDarkTokens } from "@repo/theme/signet";
import { FrappThemeProvider } from "@/lib/theme";
import { ForwardGlyph } from "@/components/control-glyphs";
import { LeadTile } from "@/components/lead-tile";
import { ListSection } from "@/components/list-section";
import { UpNextStrip } from "./up-next-strip";

/**
 * The strip's whole job is picking the *one* right event and the *one* right
 * task out of two unfiltered lists, so the selectors carry all of the risk.
 *
 * Times are built from explicit local-time constructor args rather than ISO
 * strings, because the relative labels are calendar-day comparisons and an ISO
 * string with a `Z` would shift across the day boundary depending on the host's
 * zone.
 */

const NOW = new Date(2026, 7, 16, 12, 0, 0); // 2026-08-16, midday, local

function at(year: number, month: number, day: number, hour = 12, minute = 0) {
  return new Date(year, month, day, hour, minute).toISOString();
}

describe("UpNextStrip rows", () => {
  const VIEWER = "viewer-1";
  // Each strip subscribes to the shared clock; unmounting stops its interval
  // so the next describe's fake timers own the clock.
  const mounted: ReactTestRenderer[] = [];
  afterEach(() => {
    act(() => {
      for (const tree of mounted.splice(0)) tree.unmount();
    });
  });

  function renderStrip(): ReactTestRenderer {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <FrappThemeProvider>
          <UpNextStrip
            events={[
              {
                id: "e1",
                name: "Chapter meeting",
                location: "Great Hall",
                start_time: at(2026, 7, 16, 18),
              },
            ]}
            tasks={[
              {
                id: "t1",
                title: "Ride-share list",
                due_date: "2026-08-17",
                status: "TODO",
                assignee_id: VIEWER,
              },
            ]}
            viewerUserId={VIEWER}
            now={NOW}
          />
        </FrappThemeProvider>,
      );
    });
    mounted.push(tree);
    return tree;
  }

  /** A Text node's words, nested Text included. */
  function textOf(node: ReactTestInstance): string {
    return node.children
      .map((child) => (typeof child === "string" ? child : textOf(child)))
      .join("");
  }

  function rows(tree: ReactTestRenderer) {
    return tree.root.findAll(
      (node) => (node.type as unknown as string) === "Pressable",
    );
  }

  it("leads both rows with a neutral tile and never draws the accent", () => {
    const tree = renderStrip();
    const [eventRow, taskRow] = rows(tree);

    // Each nav glyph is two filled Paths; the second is the full-strength
    // outline, so its fill is the glyph's hue.
    const outline = (tile: ReactTestInstance) =>
      tile.findAll((node) => (node.type as unknown as string) === "Path")[1]!;
    for (const row of [eventRow!, taskRow!]) {
      const tile = row.findByType(LeadTile);
      expect(tile.props.size).toBe("lead");
      expect(tile.props.on).toBe("card");
      // A state row's tile is never tinted (foundations.md §6, A place's hue).
      expect(tile.props.hue).toBeUndefined();
      expect(outline(tile).props.fill).toBe(
        signetDarkTokens.color.text.mutedForeground,
      );
      expect(
        tile.find((node) => (node.type as unknown as string) === "Svg").props
          .width,
      ).toBe(20);
    }
    expect(JSON.stringify(tree.toJSON())).not.toContain("#CB9FFF");
  });

  // #4610: on one line with its context and time, a title was cut mid word.
  it("gives each title its own line, with when and where under it", () => {
    const [eventRow, taskRow] = rows(renderStrip());
    const lines = (row: ReactTestInstance) =>
      row
        .findAll(
          (node) =>
            (node.type as unknown as string) === "Text" &&
            node.props.numberOfLines === 1,
        )
        .map((node) => textOf(node));
    expect(lines(eventRow!)).toEqual([
      "Chapter meeting",
      "Today 6:00 PM · Great Hall",
    ]);
    expect(lines(taskRow!)).toEqual(["Ride-share list", "Due tomorrow"]);
  });

  it("ends each row in the drawn chevron of a row that opens something", () => {
    for (const row of rows(renderStrip())) {
      expect(row.findAllByType(ForwardGlyph)).toHaveLength(1);
    }
  });

  it("holds both rows in one card, with the card's press feedback", () => {
    const tree = renderStrip();
    expect(tree.root.findAllByType(ListSection)).toHaveLength(1);
    const all = rows(tree);
    expect(all).toHaveLength(2);
    for (const row of all) {
      expect(row.props.android_ripple?.color).toMatch(/^rgba\(/);
      // The suite's react-native stub runs as iOS. On a card the lift is the
      // step above it.
      expect(row.props.style({ pressed: true })).toContainEqual({
        backgroundColor: signetDarkTokens.color.surface.card,
      });
      expect(row.props.style({ pressed: false })).toContain(null);
    }
  });
});

describe("UpNextStrip clock", () => {
  // Chat home never unmounts, so the strip has to move with the clock on its
  // own. Before, it memoised one `new Date()` at mount: a meeting that had
  // already started stayed UP NEXT until the app was killed.
  it("drops an event once it starts, without a remount", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(NOW);
      const events = [
        {
          id: "e1",
          name: "Chapter meeting",
          location: null,
          start_time: new Date(NOW.getTime() + 60_000).toISOString(),
        },
      ];
      let tree!: ReactTestRenderer;
      act(() => {
        tree = create(
          <FrappThemeProvider>
            <UpNextStrip events={events} tasks={[]} viewerUserId="viewer-1" />
          </FrappThemeProvider>,
        );
      });
      expect(JSON.stringify(tree.toJSON())).toContain("Chapter meeting");

      act(() => {
        vi.advanceTimersByTime(2 * 60_000);
      });
      expect(tree.toJSON()).toBeNull();
      act(() => tree.unmount());
    } finally {
      vi.useRealTimers();
    }
  });
});
