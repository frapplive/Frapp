/** @vitest-environment jsdom */
import React, { useState } from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import type { EventAttendanceDraft } from "@repo/validation";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";

/**
 * The Who's coming sheet: Everyone else first, then one row per role with the
 * same three answers, a one-line summary on top and Done to go back, at the
 * scale an imported chapter brings (a hundred roles).
 */

const CABINET = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const TIERS = [{ id: CABINET, name: "Cabinet", position: 1, permissions: [] }];
const ROLES = [
  { id: "role-officers", name: "Officers", tier_id: CABINET },
  { id: "role-new", name: "New Members" },
  { id: "role-alumni", name: "Alumni", system_key: "ALUMNI" },
  ...Array.from({ length: 100 }, (_, i) => ({
    id: `role-${i}`,
    name: `Committee ${i}`,
  })),
];

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  // The member list Who's coming names people from (#6304).
  useMembers: () => ({
    data: [
      { user_id: "u-alex", display_name: "Alex Kim" },
      { user_id: "u-sam", display_name: "Sam Lee" },
    ],
    isPending: false,
    isError: false,
  }),
  useRoles: () => ({
    data: ROLES,
    isPending: false,
    isError: false,
    isSuccess: true,
  }),
  useRoleTiers: () => ({ data: TIERS, isSuccess: true }),
}));

vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({
    accent: "#DDB844",
    accentPrimary: "#DDB844",
    accentOnPrimary: "#1A1405",
  }),
}));

import { AttendanceSheet } from "./attendance-sheet";

let latest: EventAttendanceDraft;

const dismiss = vi.fn();

function Host({
  initial = { everyone: "optional", roles: {} },
  allowRequired,
}: {
  initial?: EventAttendanceDraft;
  allowRequired?: boolean;
}) {
  const [value, setValue] = useState<EventAttendanceDraft>(initial);
  const ref = React.useRef(null);
  return (
    <AttendanceSheet
      ref={ref}
      value={value}
      allowRequired={allowRequired}
      onChange={(next) => {
        latest = next;
        setValue(next);
      }}
    />
  );
}

function render(
  initial?: EventAttendanceDraft,
  allowRequired?: boolean,
): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <Host initial={initial} allowRequired={allowRequired} />
      </FrappThemeProvider>,
      // The sheet's ref lands on the modal stand-in: give it the dismiss Done calls.
      {
        createNodeMock: (element) =>
          element.type === ("BottomSheetModal" as never) ? { dismiss } : {},
      },
    );
  });
  return tree;
}

/**
 * The list is a string stand-in under test, so its header and rows are drawn
 * here from its own props, the way the list would draw them.
 */
function list(tree: ReactTestRenderer) {
  const node = tree.root.find(
    (each) => each.type === ("BottomSheetFlatList" as never),
  );
  const props = node.props as {
    data: { id: string; name: string }[];
    ListHeaderComponent: React.ReactElement;
    renderItem: (info: {
      item: { id: string; name: string; tierEntry?: string; detail?: string };
    }) => React.ReactElement;
  };
  let header!: ReactTestRenderer;
  act(() => {
    header = create(
      <FrappThemeProvider>{props.ListHeaderComponent}</FrappThemeProvider>,
    );
  });
  return { props, header };
}

/** The People part under the roles (#6304), drawn from the list's footer. */
function footer(tree: ReactTestRenderer) {
  const node = tree.root.find(
    (each) => each.type === ("BottomSheetFlatList" as never),
  );
  let drawn!: ReactTestRenderer;
  act(() => {
    drawn = create(
      <FrappThemeProvider>
        {
          (node.props as { ListFooterComponent: React.ReactElement })
            .ListFooterComponent
        }
      </FrappThemeProvider>,
    );
  });
  return drawn;
}

/** Press the answer `label` in the radio group labelled `group`. */
function pressIn(tree: ReactTestRenderer, group: string, label: string) {
  const scope = tree.root.findAll(
    (each) => each.props.accessibilityLabel === group,
  )[0];
  if (!scope) throw new Error(`no group labelled ${group}`);
  const [node] = scope.findAll(
    (each) =>
      each.props.accessibilityLabel === label &&
      typeof each.props.onPress === "function",
  );
  if (!node) throw new Error(`nothing labelled ${label} in ${group}`);
  act(() => node.props.onPress());
}

/** A role's row, drawn the way the list would draw it. */
function row(
  tree: ReactTestRenderer,
  id: string,
  name: string,
  extra: { tierEntry?: string; detail?: string } = {},
) {
  let drawn!: ReactTestRenderer;
  act(() => {
    drawn = create(
      <FrappThemeProvider>
        {list(tree).props.renderItem({ item: { id, name, ...extra } })}
      </FrappThemeProvider>,
    );
  });
  return drawn;
}

/** Whether a row's held answer is lit (set apart) or quiet (following). */
function quiet(drawn: ReactTestRenderer): boolean {
  return drawn.root.find((each) => typeof each.props.quiet === "boolean").props
    .quiet as boolean;
}

describe("Who's coming", () => {
  it("lists every role as a row, Everyone else first, with a search at scale", () => {
    const tree = render();
    const { props, header } = list(tree);
    // The Cabinet tier, then every role.
    expect(props.data).toHaveLength(ROLES.length + 1);
    expect(props.data[0]?.name).toBe("Cabinet");
    expect(screenText(header)).toContain("Everyone else");
    expect(screenText(header)).toContain("Optional for everyone");
    expect(
      header.root.findAll(
        (each) => each.props.accessibilityLabel === "Search tiers and roles",
      ),
    ).not.toHaveLength(0);
    act(() => tree.unmount());
  });

  it("narrows the list as the officer types", () => {
    const tree = render();
    const { header } = list(tree);
    const search = header.root.find(
      (each) => each.props.accessibilityLabel === "Search tiers and roles",
    );
    act(() => search.props.onChangeText("new mem"));
    expect(list(tree).props.data.map((role) => role.name)).toEqual([
      "New Members",
    ]);
    act(() => tree.unmount());
  });

  it("sets a role apart from its row and says so in the summary", () => {
    const tree = render();
    const officers = row(tree, "role-officers", "Officers");
    expect(quiet(officers)).toBe(true);
    pressIn(officers, "Attendance for Officers", "Required");
    expect(latest).toEqual({
      everyone: "optional",
      roles: { "role-officers": "required" },
    });
    expect(screenText(list(tree).header)).toContain(
      "Officers required, everyone else optional",
    );
    expect(quiet(row(tree, "role-officers", "Officers"))).toBe(false);
    act(() => tree.unmount());
  });

  it("puts a role back with everyone else by picking the same answer", () => {
    const tree = render({
      everyone: "optional",
      roles: { "role-alumni": "not_invited" },
    });
    pressIn(
      row(tree, "role-alumni", "Alumni"),
      "Attendance for Alumni",
      "Optional",
    );
    expect(latest.roles).toEqual({});
    act(() => tree.unmount());
  });

  it("drops a role whose answer the new default matches", () => {
    const tree = render({
      everyone: "optional",
      roles: { "role-new": "required" },
    });
    pressIn(list(tree).header, "Attendance for everyone else", "Required");
    expect(latest).toEqual({ everyone: "required", roles: {} });
    act(() => tree.unmount());
  });

  it("leads with the roles set apart when it opens, and keeps the order while editing", () => {
    const tree = render({
      everyone: "optional",
      roles: { "role-officers": "required" },
    });
    // Tiers lead, then the roles set apart.
    expect(list(tree).props.data[1]!.id).toBe("role-officers");
    pressIn(
      row(tree, "role-new", "New Members"),
      "Attendance for New Members",
      "Required",
    );
    // New Members is set apart now, but stays where it was this visit.
    expect(list(tree).props.data[2]!.id).toBe("role-alumni");
    act(() => tree.unmount());
  });

  it("closes with Done, not an X, back onto the form underneath", () => {
    dismiss.mockClear();
    const tree = render();
    const { header } = list(tree);
    const done = header.root.find(
      (each) =>
        each.props.accessibilityRole === "button" &&
        typeof each.props.onPress === "function" &&
        screenTextOf(each) === "Done",
    );
    expect(
      header.root.findAll((each) => each.props.accessibilityLabel === "Close"),
    ).toHaveLength(0);
    act(() => done.props.onPress());
    expect(dismiss).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it("drops Required when it isn't allowed, but keeps a row already Required readable", () => {
    const tree = render(
      { everyone: "optional", roles: { "role-officers": "required" } },
      false,
    );
    const radios = (drawn: ReactTestRenderer, group: string) =>
      drawn.root
        .findAll((each) => each.props.accessibilityLabel === group)[0]!
        .findAll((each) => each.props.accessibilityRole === "radio")
        .map((each) => each.props.accessibilityLabel);
    expect(radios(list(tree).header, "Attendance for everyone else")).toEqual([
      "Optional",
      "On the calendar only",
      "Not invited",
    ]);
    expect(
      radios(row(tree, "role-officers", "Officers"), "Attendance for Officers"),
    ).toEqual(["Required", "Optional", "Not invited"]);
    act(() => tree.unmount());
  });

  it("says the Alumni role is left out while it follows everyone else", () => {
    const tree = render({ everyone: "required", roles: {} });
    expect(screenText(row(tree, "role-alumni", "Alumni"))).toContain(
      "Left out unless set here",
    );
    expect(screenText(row(tree, "role-new", "New Members"))).not.toContain(
      "Left out",
    );
    act(() => tree.unmount());
  });
});

function screenTextOf(node: { children: unknown[] }): string {
  return node.children
    .map((child) =>
      typeof child === "string"
        ? child
        : screenTextOf(child as { children: unknown[] }),
    )
    .join("");
}

describe("Who's coming by tier", () => {
  it("finds a tier by name, sets it whole, and its roles follow it", () => {
    const tree = render({ everyone: "not_invited", roles: {} });
    const search = list(tree).header.root.find(
      (each) => each.props.accessibilityLabel === "Search tiers and roles",
    );
    act(() => search.props.onChangeText("cabinet"));
    const rows = list(tree).props.data as {
      id: string;
      name: string;
      detail?: string;
    }[];
    expect(rows.map((each) => each.name)).toEqual(["Cabinet"]);
    expect(rows[0]?.detail).toBe("Tier · 1 role");
    const entry = `tier:${CABINET}`;
    pressIn(
      row(tree, entry, "Cabinet", { detail: "Tier · 1 role" }),
      "Attendance for Cabinet",
      "Required",
    );
    expect(latest).toEqual({
      everyone: "not_invited",
      roles: { [entry]: "required" },
    });
    expect(screenText(list(tree).header)).toContain(
      "Cabinet required, nobody else invited",
    );
    const officers = row(tree, "role-officers", "Officers", {
      tierEntry: entry,
    });
    expect(screenText(officers)).toContain("Follows Cabinet");
    act(() => tree.unmount());
  });

  it("puts the event on the calendar only from Everyone else, leaving roles on it or not invited (#6098)", () => {
    const tree = render({
      everyone: "required",
      roles: { "role-new": "not_invited", "role-officers": "optional" },
    });
    pressIn(
      list(tree).header,
      "Attendance for everyone else",
      "On the calendar only",
    );
    // Only the roles left out stay set apart: nobody attends.
    expect(latest).toEqual({
      calendarOnly: true,
      everyone: "optional",
      roles: { "role-new": "not_invited" },
      people: {},
    });
    expect(screenText(list(tree).header)).toContain(
      "New Members not invited, everyone else on the calendar only",
    );
    const radios = (drawn: ReactTestRenderer, group: string) =>
      drawn.root
        .findAll((each) => each.props.accessibilityLabel === group)[0]!
        .findAll((each) => each.props.accessibilityRole === "radio")
        .map((each) => each.props.accessibilityLabel);
    expect(
      radios(row(tree, "role-officers", "Officers"), "Attendance for Officers"),
    ).toEqual(["On the calendar only", "Not invited"]);
    pressIn(
      row(tree, "role-officers", "Officers"),
      "Attendance for Officers",
      "Not invited",
    );
    expect(latest.roles).toEqual({
      "role-new": "not_invited",
      "role-officers": "not_invited",
    });
    // Back to a normal answer: those roles stay left out.
    pressIn(list(tree).header, "Attendance for everyone else", "Optional");
    expect(latest.calendarOnly).toBeFalsy();
    expect(latest.everyone).toBe("optional");
    act(() => tree.unmount());
  });

  it("adds a person under the roles, and takes them off again (#6304)", () => {
    const tree = render({ everyone: "optional", roles: {} });
    const field = footer(tree).root.find(
      (each) =>
        each.props.accessibilityLabel === "Add a person" &&
        typeof each.props.onChangeText === "function",
    );
    act(() => field.props.onChangeText("sam"));
    const add = footer(tree).root.find(
      (each) =>
        each.props.accessibilityLabel === "Add Sam Lee" &&
        typeof each.props.onPress === "function",
    );
    act(() => add.props.onPress());
    // Everyone else is invited, so a person added is set apart as Required.
    expect(latest.people).toEqual({ "u-sam": "required" });
    expect(screenText(list(tree).header)).toContain(
      "Sam Lee required, everyone else optional",
    );

    pressIn(footer(tree), "Attendance for Sam Lee", "Not invited");
    expect(latest.people).toEqual({ "u-sam": "not_invited" });

    const remove = footer(tree).root.find(
      (each) =>
        each.props.accessibilityLabel === "Take Sam Lee off the list" &&
        typeof each.props.onPress === "function",
    );
    act(() => remove.props.onPress());
    expect(latest.people).toEqual({});
    act(() => tree.unmount());
  });
});
