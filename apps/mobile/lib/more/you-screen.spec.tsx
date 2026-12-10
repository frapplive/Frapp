/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { useRouter } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";

/**
 * #2101. s09 works out three things against "now", and a tab screen is never
 * unmounted, so a `new Date()` read once would freeze each of them:
 *
 * - the Dues chip would keep an invoice "Due" after the day it fell due;
 * - the officer's Host check-in row would keep pointing at an event whose
 *   check-in window has closed;
 * - the Study hours total would keep counting last week.
 *
 * This pins that all three move on the shared ticking clock.
 *
 * The profile's head and details are stubbed here: `you-profile.spec.tsx`
 * owns them. This file is the hub's rows and the Status row.
 *
 * It renders `app/(app)/(tabs)/you.tsx` but lives here: a spec under `app/` ships
 * as a route module (`lib/routes.spec.ts`).
 */

// Local-time constructors throughout: CI runs this suite in UTC and in
// Asia/Tokyo, and a due day and a study week are the member's own calendar.

let permissions: string[] = [];
let events: unknown[] = [];
let sessions: unknown[] | undefined;
let invoices: unknown[] = [];
let notifications: unknown[] = [];
const LOADED_USER = {
  isPending: false,
  isError: false,
  data: { display_name: "Paul Carlson" },
  refetch: () => undefined,
};
let currentUser: Record<string, unknown> = LOADED_USER;
let hiddenFeatures = new Set<string>();
/** True while `/v1/users/me/permissions` hasn't answered. */
let permissionsLoading = false;
const hiddenFeatureCalls: unknown[][] = [];
let chapterModules: Record<string, boolean> = {};
/** More of the chapter's member view: its archetype and words (#5924). */
let chapterExtra: Record<string, unknown> = {};
/** The open tenant's kind (#5933): a council's You is the member's own. */
let tenantKind: "chapter" | "council" = "chapter";
/** False while `useCurrentChapter` hasn't answered (#5281's slow-read case). */
let chapterLoaded = true;
/** What `useMyProfileStats` answers (#5281); its reads are its own spec's. */
const statsWanted: { points?: boolean; service?: boolean }[] = [];
let profileStats = {
  points: null as number | null,
  serviceHours: null as string | null,
  serviceMinutes: null as number | null,
  hasChapter: true,
  visible: true,
  pointsFailed: false,
  serviceFailed: false,
};
const invoiceReadOptions: ({ enabled?: boolean } | undefined)[] = [];
/** The points read behind the header's balance. */
const semesterRead: { points: unknown } = { points: undefined };
/** The standing read behind This semester (#5779), and Last week's. */
let standingRead: { data: unknown; isPending: boolean } = {
  data: undefined,
  isPending: false,
};
let recapRead: { data: unknown } = { data: undefined };

// `@repo/validation`'s beta list, emptied so these specs draw You as a
// chapter with dues on sees it. The beta's own case, dues off, sets
// `betaOff.keys`.
const betaOff = vi.hoisted(() => ({ keys: [] as string[] }));
// The new Frapp's preview switch (#6443): not allowed unless a test says, as the API never answers since 2026-12-10.
const newFrapp = vi.hoisted(() => ({
  value: { allowed: false, on: false },
}));
const chapterList = vi.hoisted(() => ({
  value: [{ id: "chapter-1" }] as { id: string }[],
}));

vi.mock("@repo/validation/beta-off-modules", () => ({
  get BETA_OFF_MODULES() {
    return betaOff.keys;
  },
  isBetaOffModule: (key: string) => betaOff.keys.includes(key),
}));
afterEach(() => {
  betaOff.keys = [];
});

let ownStatus: Record<string, unknown> | null = { status: "online" };
vi.mock("@/lib/account/own-status", () => ({
  useOwnStatus: () => ownStatus,
}));

vi.mock("@/components/you/profile-sections", () => ({
  PointsLabel: "PointsLabel",
  ProfileHead: "ProfileHead",
  ProfileDetails: "ProfileDetails",
  ProfileSkeleton: "ProfileSkeleton",
}));

// A host node the ref lands on, so `createNodeMock` can stand in for the sheet.
vi.mock("@/components/account/status-sheet", async () => {
  const { createElement, forwardRef } = await import("react");
  return {
    StatusSheet: forwardRef(function StatusSheet(_props, ref) {
      return createElement("StatusSheet", { ref });
    }),
  };
});

vi.mock("@/components/profile/edit-profile-sheet", async () => {
  const { forwardRef } = await import("react");
  return {
    EditProfileSheet: forwardRef(function EditProfileSheet() {
      return null;
    }),
  };
});

// More details is its own spec's business (#581, `lib/more/own-custom-fields.spec.ts`).
vi.mock("@/components/you/own-custom-fields", () => ({
  OwnCustomFieldsSection: () => null,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  // The Edit sheet's Major suggestions (#5778) are its own spec's business.
  useChapterMajors: () => [],
  useOwnAvatarTint: () => null,
  useNewFrappPreview: () => ({ data: newFrapp.value }),
  useSetNewFrappPreview: () => ({ mutate: () => {}, isPending: false }),
  useListChapters: () => ({ isSuccess: true, data: chapterList.value }),
  usePermissionList: () => permissions,
  useMyPermissions: () => permissionsRead(),
  // The rule itself is pinned in `@repo/hooks` (`unset-features.spec.tsx`).
  useHiddenUnsetFeatures: (...args: unknown[]) => {
    hiddenFeatureCalls.push(args);
    return hiddenFeatures;
  },
  useNotifications: () => ({ data: notifications }),
  useEvents: () => ({ data: events }),
  useViewerUserId: () => "user-1",
  useStudySessions: () => ({ data: sessions }),
  useInvoices: (_userId?: string, options?: { enabled?: boolean }) => {
    invoiceReadOptions.push(options);
    return { data: invoices };
  },
  useCurrentUser: () => currentUser,
  useMyPoints: () => ({ data: semesterRead.points }),
  useMyProfileStats: (wanted?: { points?: boolean; service?: boolean }) => {
    statsWanted.push(wanted ?? {});
    return profileStats;
  },
  // Their cards have their own spec (`standing-cards.spec.tsx`).
  useActivityStanding: () => ({
    ...standingRead,
    refetch: () => Promise.resolve(),
  }),
  useActivityRecap: () => recapRead,
  useCurrentChapter: () => chapterRead(),
}));

function permissionsRead() {
  return { data: permissionsLoading ? undefined : { permissions } };
}

function chapterRead() {
  return {
    data: !chapterLoaded
      ? undefined
      : {
          name: "FIJI Tau Nu",
          ...chapterExtra,
          kind: tenantKind,
          enabled_modules: chapterModules,
          theme_palette: {
            "--signet-accent-text": "#7FB2FF",
            "--signet-accent-primary": "#2D7BFF",
            "--signet-accent-on-primary": "#FFFFFF",
          },
        },
  };
}

// `useRushEntry` lives in `@repo/hooks/rush-entry` (#6457) and reads these
// by their own paths, which the barrel mock above doesn't reach.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => permissionsRead(),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => chapterRead(),
}));

import YouScreen from "@/app/(app)/(tabs)/you";
import { StandingCards } from "@/components/activity/standing-cards";
import { SemesterStripSkeleton } from "@/components/activity/semester-strip";
import { ForwardGlyph } from "@/components/control-glyphs";
import { LeadTile } from "@/components/lead-tile";
import { ListRow, ListSection } from "@/components/list-section";
import { ROLE_COLOR_HEXES } from "@repo/validation";
import { signetDarkTokens } from "@repo/theme/signet";

/**
 * Unmounted in `afterEach`, not at the end of each test: the shared clock is
 * module state, and a failed test's tree left subscribed would hold it at that
 * test's time for the next one.
 */
const mounted: ReactTestRenderer[] = [];

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <YouScreen />
      </FrappThemeProvider>,
    );
  });
  mounted.push(tree);
  return tree;
}

/** Past the next tick of the 30 s clock: no remount, no refetch. */
function tick() {
  act(() => {
    vi.advanceTimersByTime(90_000);
  });
}

const minutes = (at: Date, delta: number) =>
  new Date(at.getTime() + delta * 60_000).toISOString();

describe("You tab clock (#2101)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    permissions = [];
    events = [];
    sessions = undefined;
    invoices = [];
    notifications = [];
  });

  afterEach(() => {
    act(() => {
      for (const tree of mounted.splice(0)) tree.unmount();
    });
    vi.useRealTimers();
  });

  it("turns the Dues chip past due when the due day ends while the screen is up", () => {
    vi.setSystemTime(new Date(2026, 8, 30, 23, 59, 30));
    invoices = [
      {
        id: "inv-1",
        user_id: "user-1",
        title: "Spring dues",
        amount: 12_500,
        status: "OPEN",
        due_date: "2026-09-30",
        paid_at: null,
      },
    ];
    const tree = render();
    expect(screenText(tree)).toMatch(/(^|\n)Due September 30(\n|$)/);
    expect(screenText(tree)).not.toContain("Past due");

    tick();

    expect(screenText(tree)).toMatch(/(^|\n)Past due September 30(\n|$)/);
  });

  it("moves Host check-in to the next event when a check-in window closes while the screen is up", () => {
    const mountedAt = new Date(2026, 8, 30, 20, 0, 0);
    vi.setSystemTime(mountedAt);
    permissions = ["events:update"];
    events = [
      // Ended 14 minutes ago, so check-in's 15-minute grace closes in one.
      {
        id: "evt-1",
        name: "Chapter meeting",
        location: null,
        start_time: minutes(mountedAt, -74),
        end_time: minutes(mountedAt, -14),
        point_value: null,
        is_mandatory: false,
      },
      {
        id: "evt-2",
        name: "Rush dinner",
        location: null,
        start_time: minutes(mountedAt, 120),
        end_time: minutes(mountedAt, 180),
        point_value: null,
        is_mandatory: false,
      },
    ];
    const tree = render();
    expect(screenText(tree)).toContain("Chapter meeting");
    expect(screenText(tree)).not.toContain("Rush dinner");

    tick();

    expect(screenText(tree)).toContain("Rush dinner");
    expect(screenText(tree)).not.toContain("Chapter meeting");
  });
});

describe("You tab anatomy (#1048, #3839)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 12, 0, 0));
    currentUser = LOADED_USER;
    ownStatus = { status: "online" };
    permissions = ["members:view"]; // every member role holds it
    events = [];
    sessions = undefined;
    invoices = [];
    notifications = [];
  });

  afterEach(() => {
    act(() => {
      for (const tree of mounted.splice(0)) tree.unmount();
    });
    vi.useRealTimers();
  });

  it("opens on the profile's head, then Status, then the rows, and closes on Details (#3839)", () => {
    const tree = render();
    const order = tree.root
      .findAll(
        (node) =>
          (node.type as unknown) === "ProfileHead" ||
          (node.type as unknown) === "ProfileDetails" ||
          node.type === ListRow,
      )
      .map((node) =>
        node.type === ListRow ? node.props.label : String(node.type),
      );
    expect(order[0]).toBe("ProfileHead");
    expect(order[1]).toBe("Status");
    // Study hours and Service hours left the rows for the gauges (#5950).
    expect(order[2]).toBe("Dues");
    expect(order.at(-1)).toBe("ProfileDetails");
    expect(screenText(tree)).toMatch(/^You/);
  });

  it("draws a council's You with the member's own rows only (#5933)", () => {
    tenantKind = "council";
    permissions = ["*"];
    try {
      const tree = render();
      const rows = tree.root
        .findAllByType(ListRow)
        .map((node) => node.props.label as string);
      expect(rows).toEqual([
        "Status",
        "Directory",
        "Settings",
        "Invite members",
      ]);
      // A council reads no chapter route: no points in the title's corner.
      expect(
        tree.root.findAll((n) => (n.type as unknown) === "PointsLabel"),
      ).toHaveLength(0);
    } finally {
      tenantKind = "chapter";
    }
  });

  it("draws New Frapp under Settings only when the API allows it (#6443)", () => {
    const rows = () =>
      render()
        .root.findAllByType(ListRow)
        .map((node) => node.props.label as string);
    expect(rows()).not.toContain("New Frapp");
    newFrapp.value = { allowed: true, on: false };
    try {
      const labels = rows();
      expect(labels[labels.indexOf("Settings") + 1]).toBe("New Frapp");
    } finally {
      newFrapp.value = { allowed: false, on: false };
    }
  });

  it("draws the skeleton head and no Details while the profile loads, and keeps every row", () => {
    currentUser = { isPending: true, isError: false, data: undefined };
    const tree = render();
    expect(
      tree.root.findAll((n) => (n.type as unknown) === "ProfileSkeleton"),
    ).toHaveLength(1);
    expect(
      tree.root.findAll((n) => (n.type as unknown) === "ProfileDetails"),
    ).toHaveLength(0);
    expect(screenText(tree)).toContain("Directory");
  });

  it("says the profile failed in place of the head, and keeps every row", () => {
    currentUser = {
      isPending: false,
      isError: true,
      isFetching: false,
      data: undefined,
      refetch: vi.fn(),
    };
    const tree = render();
    const text = screenText(tree);
    expect(text).toContain("Couldn't load your profile");
    expect(text).toContain("Directory");
    expect(
      tree.root.findAll((n) => (n.type as unknown) === "ProfileHead"),
    ).toHaveLength(0);
    expect(
      tree.root.findAll((n) => (n.type as unknown) === "ProfileDetails"),
    ).toHaveLength(0);
  });

  it("names the picked status and its end on the Status row, and opens the sheet from it (#3845)", () => {
    ownStatus = {
      status: "dnd",
      statusEndsAt: new Date(2026, 10, 4, 15, 0, 0).toISOString(),
    };
    const present = vi.fn();
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <FrappThemeProvider>
          <YouScreen />
        </FrappThemeProvider>,
        {
          createNodeMock: (element) =>
            (element.type as unknown) === "StatusSheet"
              ? { present, dismiss: vi.fn() }
              : null,
        },
      );
    });
    mounted.push(tree);
    const row = tree.root.findAllByType(ListRow)[0]!;
    // Read out as "Status, Do Not Disturb": the row names what it sets.
    expect(row.props.label).toBe("Status");
    expect(row.props.value).toBe("Do Not Disturb");
    expect(row.props.description).toMatch(/3:00/);
    act(() => row.props.onPress());
    expect(present).toHaveBeenCalledTimes(1);
  });

  it("draws labels without a description line", () => {
    const text = screenText(render());
    for (const label of ["Dues", "Resources", "Directory", "Settings"]) {
      expect(text).toContain(label);
    }
  });

  it("gives no row a description line", () => {
    const rows = render().root.findAllByType(ListRow);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.props.description).toBeUndefined();
  });

  it("groups chapter tools, then your settings, then Admin", () => {
    permissions = ["members:view", "events:update"];
    const sections = render()
      .root.findAllByType(ListSection)
      .map((section) =>
        section.findAllByType(ListRow).map((row) => row.props.label),
      );
    expect(sections).toEqual([
      ["Status"],
      ["Dues", "Resources", "Directory", "Photos"],
      ["Settings"],
      ["Host check-in"],
    ]);
  });

  // One row for Documents and the minutes filed in it (#5949): shown on
  // either of the two rows' conditions it replaced, and opening Documents.
  it("draws one Resources row while Documents is shown or the chapter keeps minutes", () => {
    const labels = () =>
      render()
        .root.findAllByType(ListRow)
        .map((row) => row.props.label);
    try {
      expect(labels()).not.toContain("Documents");
      expect(labels()).not.toContain("Minutes");
      expect(labels().filter((label) => label === "Resources")).toHaveLength(1);
      // Documents unset for this member, but the chapter keeps minutes.
      hiddenFeatures = new Set(["documents"]);
      expect(labels()).toContain("Resources");
      // Neither: Documents unset and meetings beta-off, or off for the chapter.
      betaOff.keys = ["meetings"];
      expect(labels()).not.toContain("Resources");
      betaOff.keys = [];
      chapterModules = { meetings: false };
      expect(labels()).not.toContain("Resources");
      // Documents shown with meetings off.
      hiddenFeatures = new Set();
      expect(labels()).toContain("Resources");
    } finally {
      hiddenFeatures = new Set();
      chapterModules = {};
      betaOff.keys = [];
    }
  });

  it("opens Documents from the Resources row", () => {
    const push = vi.mocked(useRouter().push);
    push.mockClear();
    const row = render()
      .root.findAllByType(ListRow)
      .find((candidate) => candidate.props.label === "Resources")!;
    act(() => row.props.onPress());
    expect(push).toHaveBeenCalledWith("/documents");
  });

  it("drops the Dues row while dues is beta-off", () => {
    betaOff.keys = ["dues"];
    const labels = render()
      .root.findAllByType(ListRow)
      .map((row) => row.props.label);
    expect(labels).not.toContain("Dues");
    expect(labels).toContain("Resources");
  });

  // A member must still be able to pay an invoice the chapter already sent.
  it("keeps the Dues row for a chapter that switched dues off itself", () => {
    chapterModules = { dues: false };
    try {
      const labels = render()
        .root.findAllByType(ListRow)
        .map((row) => row.props.label);
      expect(labels).toContain("Dues");
    } finally {
      chapterModules = {};
    }
  });

  it("reads no invoices while dues is beta-off", () => {
    betaOff.keys = ["dues"];
    render();
    expect(invoiceReadOptions.at(-1)).toEqual({ enabled: false });
  });

  it("draws no Study hours or Service hours row: the gauges open them (#5950)", () => {
    const labels = render()
      .root.findAllByType(ListRow)
      .map((row) => row.props.label);
    expect(labels).not.toContain("Study hours");
    expect(labels).not.toContain("Service hours");
  });

  it("drops Resources while nobody has set it up for this member", () => {
    hiddenFeatures = new Set(["documents"]);
    // Resources stays while the chapter keeps minutes, which nobody sets up.
    chapterModules = { meetings: false };
    try {
      const labels = render()
        .root.findAllByType(ListRow)
        .map((row) => row.props.label);
      expect(labels).not.toContain("Resources");
      expect(labels).toContain("Directory");
    } finally {
      hiddenFeatures = new Set();
      chapterModules = {};
    }
  });

  it("asks the setup gate with the real permissions and the chapter's modules", () => {
    permissions = ["members:view"];
    try {
      render();
      const [perms, gate] = hiddenFeatureCalls.at(-1) as [
        string[],
        ((key: string) => boolean) | undefined,
      ];
      expect(perms).toEqual(["members:view"]);
      // A module `enabled_modules` leaves out is on.
      expect(gate?.("geofences")).toBe(true);
    } finally {
      permissions = [];
    }
  });

  // `usePermissionList` says `[]` while loading, which would read as a member
  // who holds nothing and hide an officer's rows for a beat.
  it("tells the setup gate permissions are still loading, not empty", () => {
    permissionsLoading = true;
    try {
      render();
      expect(hiddenFeatureCalls.at(-1)?.[0]).toBeUndefined();
    } finally {
      permissionsLoading = false;
    }
  });

  // foundations.md §6 "A place's hue" (Paul, 2026-11-12): a row that opens a
  // place leads with that place's tile in its own fixed hue, from the role
  // palette, which has no gold and no red. Never the chapter accent. The
  // Status row's leading mark is the status dot, whose hue is the status.
  it("leads every hub row with its place's tinted tile, never the chapter accent", () => {
    permissions = ["members:view", "events:update", "members:invite"];
    const rows = render().root.findAllByType(ListRow).slice(1);
    expect(rows.length).toBeGreaterThan(0);
    const paletteHexes: readonly string[] = ROLE_COLOR_HEXES;
    for (const row of rows) {
      const tile = row.props.leading as React.ReactElement<{
        hue?: string;
        on: string;
        children: React.ReactElement<{ color: string }>;
      }>;
      expect(tile.type, row.props.label).toBe(LeadTile);
      expect(tile.props.on).toBe("card");
      if (row.props.disabled) {
        // Nothing to host: the tile goes grey with the label.
        expect(tile.props.hue).toBeUndefined();
        expect(tile.props.children.props.color).toBe(
          signetDarkTokens.color.text.disabled,
        );
        continue;
      }
      expect(paletteHexes, row.props.label).toContain(tile.props.hue);
      expect(tile.props.children.props.color).toBe(tile.props.hue);
    }
  });

  it("gives each of the member's own places a hue no other one has", () => {
    const rows = render().root.findAllByType(ListRow).slice(1);
    const hues = rows.map(
      (row) =>
        (row.props.leading as React.ReactElement<{ hue: string }>).props.hue,
    );
    expect(new Set(hues).size).toBe(hues.length);
  });

  it("has no Notifications row: the inbox is the bell on Chat home (#3362)", () => {
    notifications = [{ id: "n-1", read_at: null }];
    const tree = render();
    expect(
      tree.root.findAllByType(ListRow).map((row) => row.props.label),
    ).not.toContain("Notifications");
  });

  it("gives every row a chevron and a press target", () => {
    const tree = render();
    const buttons = tree.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "button",
    );
    const labels = buttons.map((node) => node.props.accessibilityLabel);
    expect(labels).toEqual([
      "Status",
      "Dues",
      "Resources",
      "Directory",
      "Photos",
      "Settings",
    ]);
    // One drawn chevron inside each press target (#3628: never a typed `›`).
    for (const button of buttons) {
      expect(button.findAllByType(ForwardGlyph)).toHaveLength(1);
      expect(
        button.findAll(
          (node) =>
            (node.type as unknown) === "Text" && node.props.children === "›",
        ),
      ).toHaveLength(0);
    }
  });

  it("drops the chevron and the open-hint from a Host check-in row with nothing to host", () => {
    permissions = ["events:update"];
    const tree = render();
    const host = tree.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === "Host check-in",
    );
    expect(host.props.accessibilityState).toEqual({
      disabled: true,
      busy: false,
    });
    expect(host.props.accessibilityHint).toBeUndefined();
    expect(host.props.accessibilityValue).toEqual({
      text: "No upcoming event",
    });
    expect(host.findAllByType(ForwardGlyph)).toHaveLength(0);
  });

  it("shows the Admin section only to a member who can host", () => {
    expect(screenText(render())).not.toContain("Host check-in");
    permissions = ["events:update"];
    const text = screenText(render());
    expect(text).toContain("Admin");
    expect(text).toContain("Host check-in");
    expect(text).toContain("No upcoming event");
  });

  it("gives a member who can invite an Invite members row, first in Admin", () => {
    permissions = ["members:invite"];
    const sections = render()
      .root.findAllByType(ListSection)
      .map((section) =>
        section.findAllByType(ListRow).map((row) => row.props.label),
      );
    expect(sections.at(-1)).toEqual(["Invite members"]);

    permissions = ["*"];
    const tree = render();
    const labels = tree.root
      .findAllByType(ListSection)
      .at(-1)
      ?.findAllByType(ListRow)
      .map((row) => row.props.label);
    expect(labels).toEqual(["Invite members", "Host check-in"]);
    const row = tree.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === "Invite members",
    );
    const push = vi.mocked(useRouter().push);
    push.mockClear();
    act(() => {
      row.props.onPress();
    });
    expect(push).toHaveBeenCalledWith("/invite");
  });

  it("draws neither Chapter settings nor Switch chapter: Chat home's chapter menu holds both", () => {
    // One door each, as on web (Paul, 2026-11-19).
    permissions = ["*"];
    const text = screenText(render());
    expect(text).not.toContain("Chapter settings");
    expect(text).not.toContain("Switch chapter");
  });

  it("keeps Create a chapter for a member with no chapter, who has no chapter name to open (#1084)", () => {
    chapterList.value = [];
    try {
      const tree = render();
      const row = tree.root.find(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === "Create a chapter",
      );
      const push = vi.mocked(useRouter().push);
      push.mockClear();
      act(() => {
        row.props.onPress();
      });
      expect(push).toHaveBeenCalledWith("/(auth)/create-chapter");
    } finally {
      chapterList.value = [{ id: "chapter-1" }];
    }
    expect(screenText(render())).not.toContain("Create a chapter");
  });

  // `/v1/albums` reads under `members:view`; web gates its row the same.
  it("draws the Photos row only for a role that may read albums", () => {
    expect(screenText(render())).toContain("Photos");
    permissions = ["events:update"];
    expect(screenText(render())).not.toContain("Photos");
  });

  it("draws no Invite members row for a role that can't invite", () => {
    permissions = ["members:view", "events:update"];
    expect(screenText(render())).not.toContain("Invite members");
  });
});

/**
 * #5281 (Paul, 2026-11-17): points and service hours stop taking a card each.
 * Points is a quiet figure at the top right; service hours is the Service
 * hours row's value. Both say nothing at zero or with their module off.
 */
describe("You tab points (#5281, #5950)", () => {
  const baseStats = { ...profileStats };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 12, 0, 0));
    currentUser = LOADED_USER;
    permissions = [];
    events = [];
    sessions = undefined;
    invoices = [];
    notifications = [];
    chapterModules = {};
    profileStats = { ...baseStats };
  });

  afterEach(() => {
    act(() => {
      for (const tree of mounted.splice(0)) tree.unmount();
    });
    vi.useRealTimers();
    profileStats = { ...baseStats };
    chapterModules = {};
    chapterLoaded = true;
  });

  const pointsLabel = (tree: ReactTestRenderer) =>
    tree.root.findAll(
      (node) =>
        (node.type as unknown) === "PointsLabel" ||
        (typeof node.type === "function" && node.type.name === "PointsLabel"),
    );

  it("hands the points to the title's corner, and nothing with Points off", () => {
    profileStats.points = 60;
    const on = pointsLabel(render());
    expect(on).toHaveLength(1);
    expect(on[0]!.props.points).toBe(60);

    chapterModules = { points: false };
    expect(pointsLabel(render())).toHaveLength(0);
  });

  it("draws no points for a viewer who can't read them", () => {
    profileStats.points = 60;
    profileStats.visible = false;
    expect(pointsLabel(render())).toHaveLength(0);
  });

  it("draws no corner figure at zero, and a dash when the read failed", () => {
    profileStats.points = 0;
    expect(pointsLabel(render())).toHaveLength(0);

    profileStats.points = null;
    profileStats.pointsFailed = true;
    const failed = pointsLabel(render());
    expect(failed).toHaveLength(1);
    expect(failed[0]!.props.failed).toBe(true);
  });

  it("shows a negative balance: a fine is something the member needs to see", () => {
    profileStats.points = -5;
    expect(pointsLabel(render())[0]?.props.points).toBe(-5);
  });

  it("hides nothing while the chapter hasn't loaded: its modules count as on", () => {
    chapterLoaded = false;
    profileStats.points = 60;
    expect(pointsLabel(render())).toHaveLength(1);
  });

  it("opens the member's own points from the figure (#5950)", () => {
    profileStats.points = 60;
    const push = vi.mocked(useRouter().push);
    const label = pointsLabel(render())[0]!;
    act(() => label.props.onPress());
    expect(push).toHaveBeenLastCalledWith("/points");
  });

  it("asks for no service total: its number is on the gauge and its screen", () => {
    render();
    expect(statsWanted.at(-1)).toMatchObject({ service: false });
  });
});

describe("You tab standing (#5779)", () => {
  const baseStats = { ...profileStats };
  const STANDING = {
    points: { total: 42, rank: 5, tied: 1, ranked: 58, goal: null },
    required_events: { required: 8, attended: 6, excused: 0 },
    service: { approved_minutes: 0, pending_minutes: 0, goal_minutes: null },
    study: {
      minutes: 0,
      week_start: "2026-11-01T04:00:00.000Z",
      goal_minutes: null,
    },
    unavailable: [],
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 12, 0, 0));
    currentUser = LOADED_USER;
    permissions = [];
    profileStats = { ...baseStats };
    standingRead = { data: STANDING, isPending: false };
  });

  afterEach(() => {
    act(() => {
      for (const tree of mounted.splice(0)) tree.unmount();
    });
    vi.useRealTimers();
    profileStats = { ...baseStats };
    standingRead = { data: undefined, isPending: false };
    recapRead = { data: undefined };
  });

  it("says the house rank once, on the Points gauge, in the shared words (#5579)", () => {
    const text = screenText(render());
    expect(text.split("#5 of 58").length - 1).toBe(1);
    expect(text).not.toContain("in the house");
  });

  it("draws This semester under Status and over the rows, which Activity no longer shows", () => {
    const tree = render();
    expect(tree.root.findAllByType(StandingCards)).toHaveLength(1);
    const text = screenText(tree);
    expect(text).toContain("This semester");
    expect(text.indexOf("Status")).toBeLessThan(text.indexOf("This semester"));
    expect(text.indexOf("This semester")).toBeLessThan(
      text.indexOf("Directory"),
    );
  });

  it("holds the gauges' place while their read is out", () => {
    standingRead = { data: undefined, isPending: true };
    expect(render().root.findAllByType(SemesterStripSkeleton)).toHaveLength(1);
  });

  it("draws neither card for a member with no chapter, whose reads they are", () => {
    profileStats = { ...baseStats, hasChapter: false };
    const tree = render();
    expect(tree.root.findAllByType(StandingCards)).toHaveLength(0);
    expect(screenText(tree)).not.toContain("This semester");
  });
});

describe("You tab recruitment row (#5924)", () => {
  const RUSH = ["members:view", "rush:view"];

  afterEach(() => {
    act(() => {
      for (const tree of mounted.splice(0)) tree.unmount();
    });
    permissions = [];
    chapterModules = {};
    chapterExtra = {};
    permissionsLoading = false;
  });

  const rowLabels = (tree: ReactTestRenderer) =>
    tree.root.findAllByType(ListRow).map((row) => row.props.label);

  it("draws the row, under the chapter's own word, for members:view and rush:view", () => {
    permissions = RUSH;
    chapterExtra = { org_archetype: "nphc" };
    const tree = render();
    expect(rowLabels(tree)).toContain("Intake");
    const row = tree.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === "Intake",
    );
    const push = vi.mocked(useRouter().push);
    push.mockClear();
    act(() => {
      row.props.onPress();
    });
    expect(push).toHaveBeenCalledWith("/rush");
  });

  it("sits with the chapter's places, after the Directory", () => {
    permissions = RUSH;
    const labels = rowLabels(render());
    expect(labels.indexOf("Rush")).toBe(labels.indexOf("Directory") + 1);
  });

  it("is left out without rush:view, or without members:view", () => {
    permissions = ["members:view"];
    expect(rowLabels(render())).not.toContain("Rush");
    permissions = ["rush:view"];
    expect(rowLabels(render())).not.toContain("Rush");
  });

  it("is left out while Recruitment is off", () => {
    permissions = RUSH;
    chapterModules = { rush: false };
    expect(rowLabels(render())).not.toContain("Rush");
  });

  it("waits for the permissions and the chapter rather than flashing in", () => {
    permissions = RUSH;
    permissionsLoading = true;
    expect(rowLabels(render())).not.toContain("Rush");
    permissionsLoading = false;
    chapterLoaded = false;
    try {
      expect(rowLabels(render())).not.toContain("Rush");
    } finally {
      chapterLoaded = true;
    }
  });

  it("holds an officer's wildcard", () => {
    permissions = ["*"];
    expect(rowLabels(render())).toContain("Rush");
  });
});
