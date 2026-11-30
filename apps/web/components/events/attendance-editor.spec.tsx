import React, { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { EventAttendanceDraft } from "@repo/validation";

/**
 * The web Who's coming editor: Everyone else first, a row per role with the
 * same three answers, a one-line summary, and at real scale (a hundred roles)
 * a list that flows with the panel instead of scrolling inside it.
 */

const CABINET = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const TIERS = [{ id: CABINET, name: "Cabinet", position: 1, permissions: [] }];
const ROLES = [
  { id: "role-officers", name: "Officers", tier_id: CABINET },
  { id: "role-new", name: "New Members" },
  { id: "role-alumni", name: "Alumni", system_key: "ALUMNI" },
  ...Array.from({ length: 100 }, (_, i) => ({
    id: `role-${i}`,
    name: `Zeta committee ${i}`,
  })),
];

const MEMBERS = [
  { user_id: "u-alex", display_name: "Alex Kim", role_ids: ["role-officers"] },
  { user_id: "u-sam", display_name: "Sam Lee", role_ids: ["role-new"] },
];
vi.mock("@repo/hooks", () => ({
  useMembers: () => ({ data: MEMBERS, isLoading: false, isError: false }),
}));

import { AttendanceEditor } from "./attendance-editor";

let latest: EventAttendanceDraft | undefined;

function Host({
  initial,
  allowRequired,
}: {
  initial: EventAttendanceDraft;
  allowRequired?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <AttendanceEditor
        value={value}
        onChange={(next) => {
          latest = next;
          setValue(next);
        }}
        rolesData={ROLES}
        tiersData={TIERS}
        rolesState="ready"
        allowRequired={allowRequired}
      />
      <button
        type="button"
        onClick={() =>
          setValue({ everyone: "optional", roles: { "role-50": "required" } })
        }
      >
        Load another event
      </button>
    </>
  );
}

const group = (name: string) => screen.getByRole("radiogroup", { name });
const rowNames = () =>
  within(screen.getByRole("list", { name: "Tiers and roles" }))
    .getAllByRole("radiogroup")
    .map((each) => each.getAttribute("aria-label"));

describe("AttendanceEditor", () => {
  it("sets a role apart from its row, lights it, and says so in one line", () => {
    render(<Host initial={{ everyone: "optional", roles: {} }} />);
    expect(screen.getByText("Optional for everyone")).toBeTruthy();
    fireEvent.click(
      within(group("Attendance for Officers")).getByRole("radio", {
        name: "Required",
      }),
    );
    expect(latest).toEqual({
      everyone: "optional",
      roles: { "role-officers": "required" },
    });
    expect(
      screen.getByText("Officers required, everyone else optional"),
    ).toBeTruthy();
    // Raised (the card fill) when set apart; the edge alone while it follows
    // everyone else. Never the accent (Paul, 2026-11-24).
    const setApart = within(group("Attendance for Officers")).getByRole(
      "radio",
      { name: "Required" },
    ).className;
    expect(setApart).toContain("bg-card");
    expect(setApart).not.toContain("accent-subtle");
    const following = within(group("Attendance for Alumni")).getByRole(
      "radio",
      { name: "Optional" },
    ).className;
    expect(following).toContain("border-border");
    expect(following).not.toContain("bg-card");
  });

  it("flows with the panel: a few rows, then Show all, and search past eight", () => {
    render(<Host initial={{ everyone: "optional", roles: {} }} />);
    expect(rowNames()).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "Show all 104" }));
    expect(rowNames()).toHaveLength(104);
    fireEvent.change(screen.getByLabelText("Search tiers and roles"), {
      target: { value: "new mem" },
    });
    expect(rowNames()).toEqual(["Attendance for New Members"]);
  });

  it("keeps the order while editing, and leads with another event's roles when the form loads it", () => {
    render(
      <Host
        initial={{
          everyone: "optional",
          roles: { "role-officers": "required" },
        }}
      />,
    );
    // Tiers lead, then the roles set apart, then the rest.
    expect(rowNames()[0]).toBe("Attendance for Cabinet");
    expect(rowNames()[1]).toBe("Attendance for Officers");
    fireEvent.click(
      within(group("Attendance for New Members")).getByRole("radio", {
        name: "Required",
      }),
    );
    expect(rowNames()[1]).toBe("Attendance for Officers");
    expect(rowNames()[2]).toBe("Attendance for Alumni");
    fireEvent.click(screen.getByRole("button", { name: "Load another event" }));
    expect(rowNames()[1]).toBe("Attendance for Zeta committee 50");
  });

  it("drops Required when it isn't allowed, but keeps a row already Required readable", () => {
    render(
      <Host
        initial={{
          everyone: "optional",
          roles: { "role-officers": "required" },
        }}
        allowRequired={false}
      />,
    );
    const answers = (name: string) =>
      within(group(name))
        .getAllByRole("radio")
        .map((each) => each.textContent);
    expect(answers("Attendance for everyone else")).toEqual([
      "Optional",
      "On the calendar only",
      "Not invited",
    ]);
    expect(answers("Attendance for Officers")).toEqual([
      "Required",
      "Optional",
      "Not invited",
    ]);
  });

  it("says the Alumni role is left out while it follows everyone else", () => {
    render(<Host initial={{ everyone: "required", roles: {} }} />);
    expect(screen.getByText("Left out unless set here")).toBeTruthy();
  });

  it("finds a tier by name and sets it whole; its roles follow it", () => {
    render(<Host initial={{ everyone: "not_invited", roles: {} }} />);
    fireEvent.change(screen.getByLabelText("Search tiers and roles"), {
      target: { value: "cabinet" },
    });
    expect(rowNames()).toEqual(["Attendance for Cabinet"]);
    expect(screen.getByText("Tier · 1 role")).toBeTruthy();
    fireEvent.click(
      within(group("Attendance for Cabinet")).getByRole("radio", {
        name: "Required",
      }),
    );
    expect(latest).toEqual({
      everyone: "not_invited",
      roles: { [`tier:${CABINET}`]: "required" },
    });
    expect(
      screen.getByText("Cabinet required, nobody else invited"),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search tiers and roles"), {
      target: { value: "officers" },
    });
    expect(screen.getByText("Follows Cabinet")).toBeTruthy();
    expect(
      within(group("Attendance for Officers"))
        .getByRole("radio", { name: "Required" })
        .getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("offers On the calendar only on Everyone else; then a role is it or Not invited", () => {
    render(
      <Host
        initial={{
          everyone: "required",
          roles: { "role-officers": "optional", "role-new": "not_invited" },
        }}
      />,
    );
    const answers = (name: string) =>
      within(group(name))
        .getAllByRole("radio")
        .map((each) => each.textContent);
    expect(answers("Attendance for everyone else")).toEqual([
      "Required",
      "Optional",
      "On the calendar only",
      "Not invited",
    ]);
    fireEvent.click(
      within(group("Attendance for everyone else")).getByRole("radio", {
        name: "On the calendar only",
      }),
    );
    // Nobody attends: only the role left out stays set apart.
    expect(latest).toEqual({
      calendarOnly: true,
      everyone: "optional",
      roles: { "role-new": "not_invited" },
      people: {},
    });
    expect(answers("Attendance for Officers")).toEqual([
      "On the calendar only",
      "Not invited",
    ]);
    expect(
      within(group("Attendance for New Members"))
        .getByRole("radio", { name: "Not invited" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      screen.getByText(
        "New Members not invited, everyone else on the calendar only",
      ),
    ).toBeTruthy();
  });

  it("adds a person on top of the roles, sets their answer, and takes them off (#6304)", async () => {
    render(
      <Host
        initial={{
          everyone: "not_invited",
          roles: { "role-officers": "optional" },
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add a person" }));
    fireEvent.click(await screen.findByText("Sam Lee"));
    // Nobody else is invited, so a guest starts Optional.
    expect(latest?.people).toEqual({ "u-sam": "optional" });
    expect(
      screen.getByText("Officers and Sam Lee optional, nobody else invited"),
    ).toBeTruthy();

    const people = screen.getByRole("list", { name: "People" });
    fireEvent.click(
      within(
        within(people).getByRole("radiogroup", {
          name: "Attendance for Sam Lee",
        }),
      ).getByRole("radio", { name: "Required" }),
    );
    expect(latest?.people).toEqual({ "u-sam": "required" });

    fireEvent.click(
      screen.getByRole("button", { name: "Take Sam Lee off the list" }),
    );
    expect(latest?.people).toEqual({});
    expect(screen.queryByRole("list", { name: "People" })).toBeNull();
  });
});
