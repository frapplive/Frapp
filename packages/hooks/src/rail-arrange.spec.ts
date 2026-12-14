import { describe, expect, it } from "vitest";
import { categorySectionKey } from "@repo/validation";
import { arrangeEntries } from "./channel-arrange";
import { railChannelMove, railRowMovable, type RailItem } from "./rail-arrange";

const K1 = "0f6a3b4c-1d2e-4f50-8a9b-0c1d2e3f4a5b";
const K2 = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

const channels = [
  {
    id: "a",
    name: "announcements",
    type: "PUBLIC",
    category_id: null,
    display_order: 0,
  },
  {
    id: "b",
    name: "everyone",
    type: "PUBLIC",
    category_id: null,
    display_order: 1,
  },
  {
    id: "h",
    name: "hidden-one",
    type: "PUBLIC",
    category_id: null,
    display_order: 2,
  },
  { id: "c", name: "rush", type: "PUBLIC", category_id: K1, display_order: 0 },
  {
    id: "d",
    name: "social",
    type: "PUBLIC",
    category_id: K1,
    display_order: 1,
  },
  { id: "e", name: "exec", type: "PUBLIC", category_id: K2, display_order: 0 },
];
const categories = [
  { id: K1, name: "Committees" },
  { id: K2, name: "Officers" },
];
const entries = arrangeEntries(channels, categories);

const heading = (sectionKey: string): RailItem => ({
  kind: "heading",
  sectionKey,
});
const row = (id: string, sectionKey: string): RailItem => ({
  kind: "channel",
  id,
  sectionKey,
});

// What the rail draws: "hidden-one" is hidden by the member, so not drawn.
const C1 = categorySectionKey(K1);
const C2 = categorySectionKey(K2);
const drawn: RailItem[] = [
  heading("channels"),
  row("a", "channels"),
  row("b", "channels"),
  heading(C1),
  row("c", C1),
  row("d", C1),
  heading(C2),
  row("e", C2),
];

describe("dragging a channel in the rail (#7899 row 13)", () => {
  it("moves a channel down to its section's end, past a row the rail hides", () => {
    expect(railChannelMove(drawn, 1, 2, entries)?.write).toEqual({
      category_id: null,
      channel_ids: ["b", "h", "a"],
    });
  });

  it("drops a channel under another heading into that category, above the row drawn under it", () => {
    expect(railChannelMove(drawn, 1, 4, entries)?.write).toEqual({
      category_id: K1,
      channel_ids: ["c", "a", "d"],
    });
  });

  it("drops at a section's end when nothing is drawn under it", () => {
    expect(railChannelMove(drawn, 4, 7, entries)?.write).toEqual({
      category_id: K2,
      channel_ids: ["e", "c"],
    });
  });

  it("moves over a heading into the section above, at its end", () => {
    expect(railChannelMove(drawn, 4, 3, entries)?.write).toEqual({
      category_id: null,
      channel_ids: ["a", "b", "h", "c"],
    });
  });

  it("won't drop above every heading, or move a heading", () => {
    expect(railChannelMove(drawn, 1, 0, entries)).toBeNull();
    expect(railChannelMove(drawn, 3, 6, entries)).toBeNull();
  });

  it("never picks up or drops into Pinned or System", () => {
    const pinned: RailItem[] = [
      heading("pinned"),
      row("e", "pinned"),
      heading("channels"),
      row("a", "channels"),
    ];
    expect(railRowMovable(pinned[1])).toBe(false);
    expect(railChannelMove(pinned, 1, 3, entries)).toBeNull();
    expect(railRowMovable(pinned[3])).toBe(true);
    expect(railChannelMove(pinned, 3, 1, entries)).toBeNull();
  });

  it("does nothing for a drop where it already was", () => {
    expect(railChannelMove(drawn, 2, 2, entries)).toBeNull();
  });
});
