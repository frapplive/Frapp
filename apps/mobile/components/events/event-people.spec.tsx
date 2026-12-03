/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import type { EventAttendanceFields } from "@repo/validation";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";

/**
 * The phone's event roster for an officer or chair who may see who came but
 * not mark it (#6068): the same list and words as the officer's, with no
 * roll-call tick, no row menu and no Mark no-shows absent.
 */

const autoAbsent = vi.fn();

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useEventInvitees: () => [
    { user_id: "u-alex", display_name: "Alex Kim", avatar_url: null },
    { user_id: "u-sam", display_name: "Sam Lee", avatar_url: null },
  ],
  useAttendance: () => ({
    data: [
      {
        event_id: "evt-1",
        user_id: "u-alex",
        status: "PRESENT",
        check_in_time: null,
        excuse_reason: null,
      },
      {
        event_id: "evt-1",
        user_id: "u-sam",
        status: "EXCUSED",
        check_in_time: null,
        // The server nulls this for a view-only reader; the list never asks.
        excuse_reason: null,
      },
    ],
    isError: false,
    refetch: vi.fn(),
  }),
  useAutoAbsent: () => ({ mutateAsync: autoAbsent, isPending: false }),
  useMarkEventRosterRow: () => vi.fn(),
  useTickEventRosterRow: () => vi.fn(),
}));

vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({
    accent: "#DDB844",
    accentPrimary: "#DDB844",
    accentOnPrimary: "#1A1405",
  }),
}));

import { EventPeopleSection } from "./event-people";

const audience = {
  required_role_ids: [],
  optional_role_ids: [],
  excluded_role_ids: [],
  others_invited: true,
} as unknown as EventAttendanceFields;

function render(props: {
  canTakeAttendance: boolean;
  canSeeAttendance?: boolean;
}): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <EventPeopleSection
          eventId="evt-1"
          audience={audience}
          phase="past"
          viewerId="u-viewer"
          {...props}
        />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

const checkboxes = (tree: ReactTestRenderer) =>
  tree.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      node.props.accessibilityRole === "checkbox",
  );

describe("EventPeopleSection", () => {
  it("shows who came, read only, to a member who may only see it", () => {
    const tree = render({ canTakeAttendance: false, canSeeAttendance: true });
    const text = screenText(tree);
    // The attendance list, not Who's coming built from the same people.
    expect(text).toContain("Attendance ·");
    expect(text).not.toContain("Who's coming");
    expect(text).toContain("Alex Kim");
    expect(text).toContain("Sam Lee");
    expect(text).not.toContain("Mark no-shows absent");
    expect(checkboxes(tree)).toHaveLength(0);
  });

  it("keeps the roll call and the bulk action for whoever takes attendance", () => {
    const tree = render({ canTakeAttendance: true });
    expect(screenText(tree)).toContain("Mark no-shows absent");
    expect(checkboxes(tree).length).toBeGreaterThan(0);
  });

  it("shows who's coming, not attendance, to a member who may do neither", () => {
    const text = screenText(render({ canTakeAttendance: false }));
    expect(text).not.toContain("Attendance");
  });
});
