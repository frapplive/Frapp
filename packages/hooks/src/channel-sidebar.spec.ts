import { describe, expect, it, vi } from "vitest";
import {
  FOLD_ALL_LABEL,
  HIDE_MUTED_LABEL,
  UNFOLD_ALL_LABEL,
  UNREAD_ONLY_LABEL,
  arrangeChannelSidebar,
  chatTabCounts,
  channelListFilterMenu,
  compareLatestFirst,
  orderConversations,
  countsLookUnread,
  filtersWait,
  foldAllWrites,
  foldSectionLabel,
  quietsPlainUnread,
  sidebarMutedChannelIds,
  sidebarSections,
  sidebarUnreadCounts,
  unreadStylingMutedIds,
  type ArrangeSidebarInput,
  type SidebarUnreadCounts,
  channelsWithUnreadThreads,
  withUnreadThreadChannels,
} from "./channel-sidebar";
import type { SidebarSectionKey } from "@repo/validation";
import { groupChannelsByCategory } from "./channel-sections";

interface Row {
  id: string;
  type: string;
  name: string;
  display_order?: number | null;
}

const ch = (id: string, name = id, type = "PUBLIC"): Row => ({
  id,
  name,
  type,
});

const general = ch("general");
const alumni = ch("alumni");
const social = ch("social");
const zeta = ch("zeta");
const exec = ch("exec", "exec", "PRIVATE");
const dmMarcus = ch("dm-m", "Marcus Reid", "DM");
const dmAnna = ch("dm-a", "Anna Lee", "DM");

const CATEGORY_KEY = "category:0a000000-0000-4000-8000-000000000001" as const;

const counts = (
  entries: Record<string, [number, number]>,
): Map<string, SidebarUnreadCounts> =>
  new Map(
    Object.entries(entries).map(([id, [unreadCount, mentionCount]]) => [
      id,
      { unreadCount, mentionCount },
    ]),
  );

function arrange(overrides: Partial<ArrangeSidebarInput<Row>> = {}) {
  return arrangeChannelSidebar<Row>({
    sections: [
      { key: "channels", label: "Channels", channels: [zeta, general, social] },
      { key: CATEGORY_KEY, label: "Executive", channels: [exec, alumni] },
      { key: "direct", label: "Direct messages", channels: [dmMarcus, dmAnna] },
    ],
    pinnedIds: new Set(),
    collapsed: new Set(),
    filters: { unreadOnly: false, hideMuted: false },
    activeChannelId: null,
    titleOf: (row) => row.name,
    unreadByChannelId: new Map(),
    mutedChannelIds: new Set(),
    ...overrides,
  });
}

/** The whole layout as `key: row, row` lines, so an order change anywhere fails. */
const layout = (result: ReturnType<typeof arrange>) =>
  result.sections.map(
    (s) =>
      `${s.key}${s.collapsed ? " (folded)" : ""}: ${s.rows.map((r) => r.id).join(", ")}`,
  );

describe("filtersWait", () => {
  const out = { isPending: true };
  const landed = { isPending: false };

  it("waits only for what a filter that is on reads", () => {
    const unreadOnly = { unreadOnly: true, hideMuted: false };
    const hideMuted = { unreadOnly: false, hideMuted: true };
    const none = { unreadOnly: false, hideMuted: false };
    expect(filtersWait(unreadOnly, { counts: out, levels: landed })).toBe(true);
    expect(filtersWait(unreadOnly, { counts: landed, levels: out })).toBe(
      false,
    );
    expect(filtersWait(hideMuted, { counts: landed, levels: out })).toBe(true);
    expect(filtersWait(hideMuted, { counts: out, levels: landed })).toBe(false);
    expect(filtersWait(none, { counts: out, levels: out })).toBe(false);
  });
});

describe("arrangeChannelSidebar", () => {
  describe("sort", () => {
    it("sorts every section A–Z by the title the row shows", () => {
      expect(layout(arrange())).toEqual([
        "channels: general, social, zeta",
        `${CATEGORY_KEY}: alumni, exec`,
        // By the person's name, not the stored `dm-…` id.
        "direct: dm-a, dm-m",
      ]);
    });

    it("keeps the sections in the order the grouping gave them", () => {
      const result = arrange({
        sections: [
          { key: "direct", label: "Direct messages", channels: [dmMarcus] },
          { key: "channels", label: "Channels", channels: [general] },
        ],
      });
      expect(result.sections.map((s) => s.key)).toEqual(["direct", "channels"]);
    });

    it("puts a section the chapter arranged in its order, unarranged rows after A–Z (#4178)", () => {
      const result = arrange({
        sections: [
          {
            key: "channels",
            label: "Channels",
            channels: [
              { ...general, display_order: 1 },
              { ...zeta, display_order: 0 },
              social,
              alumni,
            ],
          },
        ],
      });
      expect(layout(result)).toEqual([
        "channels: zeta, general, alumni, social",
      ]);
    });

    it("keeps Pinned A–Z whatever order the chapter set, since pins carry none", () => {
      const result = arrange({
        sections: [
          {
            key: "channels",
            label: "Channels",
            channels: [
              { ...zeta, display_order: 0 },
              { ...general, display_order: 1 },
            ],
          },
        ],
        pinnedIds: new Set(["zeta", "general"]),
      });
      expect(layout(result)).toEqual(["pinned: general, zeta"]);
    });

    it("breaks a tie between equal titles by id, so the order is stable", () => {
      const a = ch("b-id", "same");
      const b = ch("a-id", "same");
      const result = arrange({
        sections: [{ key: "channels", label: "Channels", channels: [a, b] }],
      });
      expect(result.sections[0]!.rows.map((r) => r.id)).toEqual([
        "a-id",
        "b-id",
      ]);
    });
  });

  // Always the chapter's order (Paul, 2026-11-24, #5947): the member's
  // Recent and A–Z sorts of #2877 are gone.
  describe("chapter order", () => {
    const ordered = {
      key: "channels" as const,
      label: "Channels",
      channels: [
        { ...general, display_order: 1 },
        { ...zeta, display_order: 0 },
        social,
        alumni,
      ],
    };

    it("draws every section in the chapter's order, then A to Z", () => {
      expect(layout(arrange({ sections: [ordered] }))).toEqual([
        "channels: zeta, general, alumni, social",
      ]);
    });

    it("keeps Pinned A to Z, since pins carry no chapter order", () => {
      const result = arrange({
        sections: [ordered],
        pinnedIds: new Set(["zeta", "alumni"]),
      });
      expect(layout(result)[0]).toBe("pinned: alumni, zeta");
    });

    it("a muted channel's quiet unread is dropped by Unread only", () => {
      const result = arrange({
        sections: [ordered],
        filters: { unreadOnly: true, hideMuted: false },
        unreadByChannelId: counts({ zeta: [2, 0], alumni: [1, 1] }),
        mutedChannelIds: new Set(["zeta", "alumni"]),
      });
      // alumni's mention gets past the mute; zeta's plain unread does not.
      expect(layout(result)).toEqual(["channels: alumni"]);
    });
  });

  describe("pinned", () => {
    it("moves pinned rows into a Pinned section on top, sorted the same way", () => {
      const result = arrange({ pinnedIds: new Set(["zeta", "dm-m", "exec"]) });
      expect(layout(result)).toEqual([
        "pinned: exec, dm-m, zeta",
        "channels: general, social",
        `${CATEGORY_KEY}: alumni`,
        "direct: dm-a",
      ]);
      expect(result.sections[0]!.label).toBe("Pinned");
    });

    it("draws no Pinned section when nothing is pinned", () => {
      expect(arrange().sections[0]!.key).toBe("channels");
    });

    it("ignores a pinned id that is not in the list", () => {
      expect(arrange({ pinnedIds: new Set(["gone"]) }).sections[0]!.key).toBe(
        "channels",
      );
    });

    it("keeps pinned rows through both filters", () => {
      const result = arrange({
        pinnedIds: new Set(["zeta"]),
        filters: { unreadOnly: true, hideMuted: true },
        mutedChannelIds: new Set(["zeta"]),
        unreadByChannelId: counts({ general: [1, 0] }),
      });
      expect(layout(result)).toEqual(["pinned: zeta", "channels: general"]);
    });
  });

  describe("unread only", () => {
    it("keeps only rows with something unread", () => {
      const result = arrange({
        filters: { unreadOnly: true, hideMuted: false },
        unreadByChannelId: counts({ social: [3, 0], exec: [1, 1] }),
      });
      expect(layout(result)).toEqual([
        "channels: social",
        `${CATEGORY_KEY}: exec`,
      ]);
    });

    it("counts an unread DM", () => {
      const result = arrange({
        filters: { unreadOnly: true, hideMuted: false },
        unreadByChannelId: counts({ "dm-a": [1, 0] }),
      });
      expect(layout(result)).toEqual(["direct: dm-a"]);
    });

    it("keeps a row whose mention count is set even if its unread count reads 0", () => {
      const result = arrange({
        filters: { unreadOnly: true, hideMuted: false },
        unreadByChannelId: counts({ alumni: [0, 1] }),
      });
      expect(layout(result)).toEqual([`${CATEGORY_KEY}: alumni`]);
    });

    it("filters nothing while the counts are unknown", () => {
      const result = arrange({
        filters: { unreadOnly: true, hideMuted: false },
        unreadByChannelId: undefined,
      });
      expect(layout(result)).toEqual(layout(arrange()));
      expect(result.emptiedByFilters).toBe(false);
    });

    it("always keeps the open channel", () => {
      const result = arrange({
        filters: { unreadOnly: true, hideMuted: false },
        activeChannelId: "zeta",
      });
      expect(layout(result)).toEqual(["channels: zeta"]);
    });
  });

  describe("hide muted", () => {
    it("drops muted rows", () => {
      const result = arrange({
        filters: { unreadOnly: false, hideMuted: true },
        mutedChannelIds: new Set(["general", "social", "zeta", "dm-a"]),
      });
      expect(layout(result)).toEqual([
        `${CATEGORY_KEY}: alumni, exec`,
        "direct: dm-m",
      ]);
    });

    it("keeps a muted row that has an unread @-mention", () => {
      const result = arrange({
        filters: { unreadOnly: false, hideMuted: true },
        mutedChannelIds: new Set(["general", "social"]),
        unreadByChannelId: counts({ general: [4, 1], social: [9, 0] }),
      });
      expect(result.sections[0]!.rows.map((r) => r.id)).toEqual([
        "general",
        "zeta",
      ]);
    });

    it("keeps a muted DM with anything unread, since a DM addresses the member", () => {
      const result = arrange({
        filters: { unreadOnly: false, hideMuted: true },
        mutedChannelIds: new Set(["dm-a", "dm-m"]),
        unreadByChannelId: counts({ "dm-a": [1, 0] }),
      });
      expect(layout(result)).toContain("direct: dm-a");
    });

    it("hides nothing while the levels are unknown", () => {
      const result = arrange({
        filters: { unreadOnly: false, hideMuted: true },
        mutedChannelIds: undefined,
      });
      expect(layout(result)).toEqual(layout(arrange()));
    });

    it("always keeps the open channel", () => {
      const result = arrange({
        filters: { unreadOnly: false, hideMuted: true },
        mutedChannelIds: new Set(["general"]),
        activeChannelId: "general",
      });
      expect(result.sections[0]!.rows.map((r) => r.id)).toContain("general");
    });
  });

  describe("both filters", () => {
    it("keeps a row only when it passes both", () => {
      const result = arrange({
        filters: { unreadOnly: true, hideMuted: true },
        // social: unread, not muted → kept. zeta: unread, muted → dropped.
        // general: muted with a mention → kept. alumni: read → dropped.
        mutedChannelIds: new Set(["zeta", "general"]),
        unreadByChannelId: counts({
          social: [2, 0],
          zeta: [5, 0],
          general: [1, 1],
        }),
      });
      expect(layout(result)).toEqual(["channels: general, social"]);
    });

    it("reports that the filters emptied the list", () => {
      const result = arrange({
        filters: { unreadOnly: true, hideMuted: true },
      });
      expect(result.sections).toEqual([]);
      expect(result.emptiedByFilters).toBe(true);
    });

    it("does not call an empty chapter emptied by filters", () => {
      const result = arrange({
        sections: [],
        filters: { unreadOnly: true, hideMuted: true },
      });
      expect(result.emptiedByFilters).toBe(false);
    });
  });

  describe("folding", () => {
    it("folds a section with nothing new to its heading", () => {
      const result = arrange({ collapsed: new Set(["channels"]) });
      expect(result.sections[0]).toEqual({
        key: "channels",
        label: "Channels",
        collapsed: true,
        rows: [],
      });
    });

    // #6053, Discord's collapsed categories: folding hides what the member
    // has read, never what is new.
    it("keeps every channel with something new in view under a folded heading", () => {
      const result = arrange({
        collapsed: new Set(["channels", CATEGORY_KEY]),
        unreadByChannelId: counts({ zeta: [3, 0], general: [2, 1] }),
      });
      expect(layout(result)).toEqual([
        "channels (folded): general, zeta",
        `${CATEGORY_KEY} (folded): `,
        "direct: dm-a, dm-m",
      ]);
    });

    it("keeps the open channel visible under a folded heading", () => {
      const result = arrange({
        collapsed: new Set(["channels"]),
        activeChannelId: "social",
      });
      expect(layout(result)[0]).toBe("channels (folded): social");
    });

    // Shawn, 2026-11-13 (#3999): a muted channel's plain unread stays quiet,
    // as its row reads as read. A mention, or a DM, still gets past the mute.
    it("drops a muted channel's plain unread, keeping one that addresses the member", () => {
      const result = arrange({
        filters: { unreadOnly: true, hideMuted: false },
        mutedChannelIds: new Set(["general", "social", "dm-m"]),
        unreadByChannelId: counts({
          general: [5, 0],
          social: [3, 1],
          zeta: [2, 0],
          "dm-m": [1, 0],
        }),
      });
      expect(layout(result)).toEqual([
        "channels: social, zeta",
        "direct: dm-m",
      ]);
    });

    it("folds away a muted channel's plain unread, but not its mention", () => {
      const result = arrange({
        collapsed: new Set(["channels"]),
        mutedChannelIds: new Set(["general", "social"]),
        unreadByChannelId: counts({ general: [7, 0], social: [3, 1] }),
      });
      expect(layout(result)[0]).toBe("channels (folded): social");
    });

    it("keeps a muted channel's unread in view while the mute levels are unknown", () => {
      // Missing data never quiets a row, the rule the filters already follow.
      const result = arrange({
        collapsed: new Set(["channels"]),
        mutedChannelIds: undefined,
        unreadByChannelId: counts({ general: [7, 0] }),
      });
      expect(layout(result)[0]).toBe("channels (folded): general");
    });

    // #6471: a client passes the rows' own rule, so a fold keeps no row its
    // row draws read, whatever the filter's set says.
    it("quiets by quietsPlainUnread when given, over the filter's set", () => {
      const result = arrange({
        collapsed: new Set(["channels"]),
        mutedChannelIds: undefined,
        quietsPlainUnread: (id) => id !== "social",
        unreadByChannelId: counts({ general: [7, 0], social: [2, 0] }),
      });
      expect(layout(result)[0]).toBe("channels (folded): social");
    });

    it("keeps nothing in view while the unread counts are unknown", () => {
      // Unknown is not "unread": the folded section stays folded.
      const result = arrange({
        collapsed: new Set(["channels"]),
        unreadByChannelId: undefined,
      });
      expect(layout(result)[0]).toBe("channels (folded): ");
    });

    it("shows only rows that passed the filters", () => {
      const result = arrange({
        collapsed: new Set(["channels"]),
        filters: { unreadOnly: false, hideMuted: true },
        mutedChannelIds: new Set(["general"]),
        unreadByChannelId: counts({ general: [7, 1], social: [2, 0] }),
      });
      // A mention gets general past Hide muted, as it does unfolded.
      expect(layout(result)[0]).toBe("channels (folded): general, social");
    });

    it("keeps an unread DM in view under a folded Direct section", () => {
      const result = arrange({
        collapsed: new Set(["direct"]),
        unreadByChannelId: counts({ "dm-m": [1, 0] }),
      });
      const direct = result.sections.find((s) => s.key === "direct");
      expect(direct).toMatchObject({ collapsed: true, rows: [dmMarcus] });
    });

    it("folds Pinned and categories by their own keys", () => {
      const result = arrange({
        pinnedIds: new Set(["general"]),
        collapsed: new Set(["pinned", CATEGORY_KEY]),
      });
      expect(layout(result)).toEqual([
        "pinned (folded): ",
        "channels: social, zeta",
        `${CATEGORY_KEY} (folded): `,
        "direct: dm-a, dm-m",
      ]);
    });

    it("ignores a folded key that names no section", () => {
      const result = arrange({ collapsed: new Set(["category:gone"]) });
      expect(layout(result)).toEqual(layout(arrange()));
    });
  });

  it("leaves out a section with no rows", () => {
    const result = arrange({
      sections: [
        { key: "channels", label: "Channels", channels: [] },
        { key: "direct", label: "Direct messages", channels: [dmAnna] },
      ],
    });
    expect(result.sections.map((s) => s.key)).toEqual(["direct"]);
  });
});

describe("sidebarSections", () => {
  const CATEGORY_ID = "0A000000-0000-4000-8000-000000000001";
  const rows: { id: string; type: string; category_id?: string | null }[] = [
    { id: "g", type: "PUBLIC", category_id: null },
    { id: "e", type: "PRIVATE", category_id: CATEGORY_ID },
    { id: "d", type: "DM", category_id: CATEGORY_ID },
  ];

  it("keys every section the way the server stores folds", () => {
    const sections = sidebarSections(
      groupChannelsByCategory(rows, [{ id: CATEGORY_ID, name: "Executive" }]),
      { channels: "Channels", direct: "Direct messages" },
      { label: "System", channels: [{ id: "audit", type: "PUBLIC" }] },
    );
    expect(
      sections.map((s) => [s.key, s.label, s.channels.map((c) => c.id)]),
    ).toEqual([
      ["channels", "Channels", ["g"]],
      // Lower-cased, as Postgres prints a uuid and the server validates it.
      ["category:0a000000-0000-4000-8000-000000000001", "Executive", ["e"]],
      ["direct", "Direct messages", ["d"]],
      ["system", "System", ["audit"]],
    ]);
  });

  it("draws no System section unless the client splits one off", () => {
    const sections = sidebarSections(groupChannelsByCategory(rows, []), {
      channels: "CHANNELS",
      direct: "DIRECT",
    });
    expect(sections.map((s) => s.key)).toEqual(["channels", "direct"]);
  });
});

describe("sidebarUnreadCounts and sidebarMutedChannelIds", () => {
  const unreadRows = [{ channel_id: "a", unread_count: 2, mention_count: 1 }];
  const levelRows = [
    { channel_id: "a", level: "off" },
    { channel_id: "b", level: "mentions" },
  ];

  it("reads the rows once they have loaded", () => {
    expect(sidebarUnreadCounts({ data: unreadRows, isError: false })).toEqual(
      new Map([["a", { unreadCount: 2, mentionCount: 1 }]]),
    );
    expect(sidebarMutedChannelIds({ data: levelRows, isError: false })).toEqual(
      new Set(["a"]),
    );
  });

  it("is unknown before the first read", () => {
    expect(
      sidebarUnreadCounts({ data: undefined, isError: false }),
    ).toBeUndefined();
    expect(
      sidebarMutedChannelIds({ data: undefined, isError: false }),
    ).toBeUndefined();
  });

  it("is unknown after a failed refetch, though the old rows are still there", () => {
    expect(
      sidebarUnreadCounts({ data: unreadRows, isError: true }),
    ).toBeUndefined();
    expect(
      sidebarMutedChannelIds({ data: levelRows, isError: true }),
    ).toBeUndefined();
  });
});

describe("unreadStylingMutedIds and quietsPlainUnread (#6471)", () => {
  const levelRows = [
    { channel_id: "a", level: "off" },
    { channel_id: "b", level: "mentions" },
  ];

  it("quiets the muted channels once levels are known", () => {
    const muted = unreadStylingMutedIds(levelRows);
    expect(muted).toEqual(new Set(["a"]));
    expect(quietsPlainUnread(muted, "a")).toBe(true);
    expect(quietsPlainUnread(muted, "b")).toBe(false);
  });

  it("quiets every channel's plain unread while no levels were ever known", () => {
    const muted = unreadStylingMutedIds(undefined);
    expect(muted).toBeUndefined();
    expect(quietsPlainUnread(muted, "a")).toBe(true);
    expect(quietsPlainUnread(muted, "b")).toBe(true);
    // A mention still lights through it.
    expect(
      countsLookUnread(
        false,
        { unreadCount: 2, mentionCount: 1 },
        quietsPlainUnread(muted, "b"),
      ),
    ).toBe(true);
  });

  it("knows no channel as muted from an empty answer", () => {
    expect(quietsPlainUnread(unreadStylingMutedIds([]), "a")).toBe(false);
  });

  it("lights a channel named lit while no levels are known, and only then", () => {
    const lit = new Set(["b"]);
    expect(quietsPlainUnread(undefined, "b", lit)).toBe(false);
    expect(quietsPlainUnread(undefined, "a", lit)).toBe(true);
    // Known levels decide; a lit muted channel stays quiet.
    expect(quietsPlainUnread(new Set(["b"]), "b", lit)).toBe(true);
  });
});

describe("Fold all (#6053)", () => {
  const all = [
    { key: "pinned" as const },
    { key: "channels" as const },
    { key: CATEGORY_KEY },
    { key: "direct" as const },
    { key: "system" as const },
  ];

  it("folds only the headings drawn, never Pinned or Direct messages", () => {
    // `system` is hidden (every channel pinned or filtered away): it draws
    // no heading, so Fold all leaves it as it is.
    const drawn = [
      { key: "pinned" as const },
      { key: "channels" as const },
      { key: CATEGORY_KEY },
      { key: "direct" as const },
    ];
    expect(
      foldAllWrites({ drawn, all, collapsed: new Set(), fold: true }),
    ).toEqual(["channels", CATEGORY_KEY]);
  });

  it("writes only the sections whose state changes", () => {
    expect(
      foldAllWrites({
        drawn: all,
        all,
        collapsed: new Set(["channels"]),
        fold: true,
      }),
    ).toEqual([CATEGORY_KEY, "system"]);
  });

  it("unfolds every folded section, hidden ones too, but not Pinned", () => {
    expect(
      foldAllWrites({
        drawn: [{ key: "channels" }],
        all,
        collapsed: new Set(["pinned", "channels", "system", "category:gone"]),
        fold: false,
      }),
    ).toEqual(["channels", "system"]);
  });

  it("names the heading's own fold by its state", () => {
    expect(foldSectionLabel("Committees", false)).toBe("Fold Committees");
    expect(foldSectionLabel("Committees", true)).toBe("Unfold Committees");
  });
});

describe("the channel list's filter menu (#6670, #6980)", () => {
  const off = { unreadOnly: false, hideMuted: false };
  const menu = (
    drawn: { key: SidebarSectionKey; collapsed: boolean }[],
    filters = off,
    all: { key: SidebarSectionKey }[] = drawn,
  ) => {
    const setFilter = vi.fn();
    const setCollapsed = vi.fn();
    const result = channelListFilterMenu({
      drawn,
      all,
      collapsed: new Set(
        drawn.filter((section) => section.collapsed).map((s) => s.key),
      ),
      filters,
      setFilter,
      setCollapsed,
    });
    const labels = result.entries.map((entry) =>
      entry === "separator" ? entry : entry.label,
    );
    const pick = (label: string) => {
      const entry = result.entries.find(
        (each) => each !== "separator" && each.label === label,
      );
      if (!entry || entry === "separator") throw new Error(`no ${label}`);
      entry.onSelect();
    };
    return { ...result, labels, pick, setFilter, setCollapsed };
  };

  it("lists Unread only, Hide muted, a line and Fold all, in that order", () => {
    const m = menu([
      { key: "channels", collapsed: false },
      { key: CATEGORY_KEY, collapsed: false },
    ]);
    expect(m.labels).toEqual([
      UNREAD_ONLY_LABEL,
      HIDE_MUTED_LABEL,
      "separator",
      FOLD_ALL_LABEL,
    ]);
    expect(m.filtersOn).toBe(false);
    m.pick(FOLD_ALL_LABEL);
    expect(m.setCollapsed.mock.calls).toEqual([
      [{ sectionKey: "channels", collapsed: true }],
      [{ sectionKey: CATEGORY_KEY, collapsed: true }],
    ]);
  });

  it("offers Fold all only with more than one heading, Pinned not counted", () => {
    expect(
      menu([
        { key: "pinned", collapsed: false },
        { key: "channels", collapsed: false },
      ]).labels,
    ).toEqual([UNREAD_ONLY_LABEL, HIDE_MUTED_LABEL]);
  });

  it("toggles each filter, checks the one on and lights the symbol", () => {
    const m = menu([{ key: "channels", collapsed: false }], {
      unreadOnly: false,
      hideMuted: true,
    });
    expect(m.filtersOn).toBe(true);
    expect(
      m.entries.map((entry) => (entry === "separator" ? null : entry.checked)),
    ).toEqual([false, true]);
    m.pick(UNREAD_ONLY_LABEL);
    m.pick(HIDE_MUTED_LABEL);
    expect(m.setFilter.mock.calls).toEqual([
      [{ unread_only: true }],
      [{ hide_muted: false }],
    ]);
  });

  it("offers Unfold all once every heading is folded, and unfolds hidden ones too", () => {
    const drawn = [
      { key: "channels" as const, collapsed: true },
      { key: CATEGORY_KEY, collapsed: true },
    ];
    const setFilter = vi.fn();
    const setCollapsed = vi.fn();
    const { entries } = channelListFilterMenu({
      drawn,
      all: [...drawn, { key: "system" }],
      collapsed: new Set(["channels", CATEGORY_KEY, "system"]),
      filters: off,
      setFilter,
      setCollapsed,
    });
    const last = entries.at(-1);
    if (!last || last === "separator") throw new Error("no fold entry");
    expect(last.label).toBe(UNFOLD_ALL_LABEL);
    expect(last.kind).toBe("unfold_all");
    last.onSelect();
    expect(setCollapsed.mock.calls.map(([write]) => write.sectionKey)).toEqual([
      "channels",
      CATEGORY_KEY,
      "system",
    ]);
  });
});

describe("compareLatestFirst (#3774)", () => {
  it("puts the newest conversation first, one with no message last, ties A to Z", () => {
    const at: Record<string, string> = {
      a: "2026-11-12T01:00:00.000Z",
      b: "2026-11-12T02:00:00.000Z",
    };
    const title: Record<string, string> = {
      a: "Zed",
      b: "Amy",
      c: "Cal",
      d: "Bo",
    };
    const rows = ["c", "a", "d", "b"].map((id) => ({ id }));
    rows.sort(
      compareLatestFirst(
        (row) => at[row.id],
        (row) => title[row.id]!,
      ),
    );
    expect(rows.map((row) => row.id)).toEqual(["b", "a", "d", "c"]);
  });
});

describe("countsLookUnread (#3999)", () => {
  const plain = { unreadCount: 3, mentionCount: 0 };
  it("draws plain unread as unread unless the channel is muted", () => {
    expect(countsLookUnread(false, plain, false)).toBe(true);
    expect(countsLookUnread(false, plain, true)).toBe(false);
  });
  it("lets a mention or a DM past the mute", () => {
    expect(
      countsLookUnread(false, { unreadCount: 3, mentionCount: 1 }, true),
    ).toBe(true);
    expect(countsLookUnread(true, plain, true)).toBe(true);
  });
  it("treats a mention as unread even when the counts disagree", () => {
    expect(
      countsLookUnread(false, { unreadCount: 0, mentionCount: 1 }, false),
    ).toBe(true);
    expect(
      countsLookUnread(false, { unreadCount: 0, mentionCount: 0 }, false),
    ).toBe(false);
  });
});

describe("threads under their channel (#5277, #5300)", () => {
  it("names each channel whose listed thread has new replies", () => {
    const ids = channelsWithUnreadThreads(
      new Map([
        ["c-1", [{ unread_count: 0 }, { unread_count: 2 }]],
        ["c-2", [{ unread_count: 0 }]],
      ]),
    );
    expect([...ids]).toEqual(["c-1"]);
  });

  it("counts a read channel with an unread thread as one unread, keeping its mentions", () => {
    const counts = new Map([
      ["c-1", { unreadCount: 0, mentionCount: 0 }],
      ["c-2", { unreadCount: 4, mentionCount: 1 }],
    ]);
    const merged = withUnreadThreadChannels(
      counts,
      new Set(["c-1", "c-2", "c-3"]),
    );
    expect(merged?.get("c-1")).toEqual({ unreadCount: 1, mentionCount: 0 });
    expect(merged?.get("c-2")).toEqual({ unreadCount: 4, mentionCount: 1 });
    expect(merged?.get("c-3")).toEqual({ unreadCount: 1, mentionCount: 0 });
    // The server's map is never written.
    expect(counts.get("c-1")?.unreadCount).toBe(0);
  });

  it("leaves unknown counts unknown, and the same map when no thread is unread", () => {
    expect(
      withUnreadThreadChannels(undefined, new Set(["c-1"])),
    ).toBeUndefined();
    const counts = new Map();
    expect(withUnreadThreadChannels(counts, new Set())).toBe(counts);
  });
});

describe("orderConversations", () => {
  type Row = { id: string; at?: string; title: string; pinned?: boolean };
  const by = {
    latestAt: (row: Row) => row.at,
    title: (row: Row) => row.title,
    pinned: (row: Row) => !!row.pinned,
  };

  it("lists the newest first, and pinned ones ahead of the rest", () => {
    const rows: Row[] = [
      { id: "old", at: "2026-12-01T10:00:00Z", title: "Ada" },
      { id: "new", at: "2026-12-03T10:00:00Z", title: "Bo" },
      {
        id: "pinned-old",
        at: "2026-11-01T10:00:00Z",
        title: "Cy",
        pinned: true,
      },
      { id: "quiet", title: "Di" },
    ];
    expect(orderConversations(rows, by).map((row) => row.id)).toEqual([
      "pinned-old",
      "new",
      "old",
      "quiet",
    ]);
  });

  it("leaves the list it was given as it was", () => {
    const rows: Row[] = [
      { id: "a", at: "2026-12-01T10:00:00Z", title: "Ada" },
      { id: "b", at: "2026-12-02T10:00:00Z", title: "Bo" },
    ];
    orderConversations(rows, by);
    expect(rows.map((row) => row.id)).toEqual(["a", "b"]);
  });
});

/** The phone's Chat and Messages tabs and web's Messages row (#8300). */
describe("chatTabCounts", () => {
  const channels = [
    { id: "general", type: "PUBLIC" },
    { id: "rush", type: "PRIVATE" },
    { id: "social", type: "PUBLIC" },
    { id: "alex", type: "DM" },
    { id: "group", type: "GROUP_DM" },
    { id: "quiet-dm", type: "DM" },
  ];
  const unread = new Map([
    ["general", { unreadCount: 9, mentionCount: 2 }],
    ["rush", { unreadCount: 1, mentionCount: 1 }],
    ["social", { unreadCount: 40, mentionCount: 0 }],
    ["alex", { unreadCount: 3, mentionCount: 0 }],
    ["group", { unreadCount: 1, mentionCount: 1 }],
    ["quiet-dm", { unreadCount: 0, mentionCount: 0 }],
  ]);

  it("counts channel pings and conversations with something new", () => {
    expect(chatTabCounts(channels, unread)).toEqual({
      pings: 3,
      conversations: 2,
    });
  });

  it("leaves out the chat that is open", () => {
    expect(chatTabCounts(channels, unread, "alex")).toEqual({
      pings: 3,
      conversations: 1,
    });
    expect(chatTabCounts(channels, unread, "general").pings).toBe(1);
  });

  it("adds nothing for a channel that is only unread", () => {
    expect(
      chatTabCounts([{ id: "social", type: "PUBLIC" }], unread).pings,
    ).toBe(0);
  });

  it("is 0 while the channels or the counts are unknown", () => {
    expect(chatTabCounts(undefined, unread)).toEqual({
      pings: 0,
      conversations: 0,
    });
    expect(chatTabCounts(channels, undefined)).toEqual({
      pings: 0,
      conversations: 0,
    });
  });
});
