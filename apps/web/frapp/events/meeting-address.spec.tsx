import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeetingAddress, meetingAddressTarget } from "./meeting-address";

/**
 * Today's minutes addresses in the new look (3B12, #7290): each replaces
 * itself with where Calendar keeps the minutes, or goes back to today's
 * page for minutes it can't place.
 */
const state = vi.hoisted(() => ({
  replace: vi.fn(),
  meeting: { data: undefined, isError: false } as {
    data: { event_id: string | null; status: "draft" | "posted" } | undefined;
    isError: boolean;
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: state.replace }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMeeting: () => state.meeting,
}));

afterEach(cleanup);
beforeEach(() => {
  state.replace.mockReset();
  state.meeting = { data: undefined, isError: false };
});

const POSTED = { event_id: "e1", status: "posted" as const };
const DRAFT = { event_id: "e1", status: "draft" as const };
const NO_EVENT = { event_id: null, status: "posted" as const };

describe("meetingAddressTarget", () => {
  it.each([
    ["minutes", POSTED, "/events?event=e1"],
    ["transcript", POSTED, "/events?event=e1&part=transcript"],
    ["notes", POSTED, "/events?event=e1"],
    ["minutes", DRAFT, "/events?minutes=m1"],
    ["transcript", DRAFT, "/events?minutes=m1"],
    ["notes", DRAFT, "/events?event=e1"],
    // Posted minutes with no event have their own page (#7809).
    ["minutes", NO_EVENT, "/events?meeting=m1"],
    ["transcript", NO_EVENT, "/events?meeting=m1&part=transcript"],
  ] as const)("opens %s of %j at %s", (part, meeting, target) => {
    expect(meetingAddressTarget("m1", part, meeting)).toBe(target);
  });

  it.each([
    ["notes", NO_EVENT, "/meetings/m1/notes?frapp_new=0"],
    [
      "notes",
      { event_id: null, status: "draft" as const },
      "/meetings/m1/notes?frapp_new=0",
    ],
    ["minutes", null, "/meetings/m1?frapp_new=0"],
    ["notes", null, "/meetings/m1/notes?frapp_new=0"],
  ] as const)(
    "keeps %s of %j on today's page, marked for it",
    (part, meeting, target) => {
      expect(meetingAddressTarget("m1", part, meeting)).toBe(target);
    },
  );

  it("carries the address's query back to today's page", () => {
    expect(meetingAddressTarget("m1", "minutes", null, "from=push")).toBe(
      "/meetings/m1?from=push&frapp_new=0",
    );
  });
});

describe("MeetingAddress", () => {
  it("waits for the minutes, then replaces itself with where they open", () => {
    const { rerender } = render(
      <MeetingAddress meetingId="m1" part="transcript" />,
    );
    expect(state.replace).not.toHaveBeenCalled();
    state.meeting = { data: POSTED, isError: false };
    rerender(<MeetingAddress meetingId="m1" part="transcript" />);
    expect(state.replace).toHaveBeenCalledWith(
      "/events?event=e1&part=transcript",
    );
  });

  it("goes back to today's page when the read fails", () => {
    state.meeting = { data: undefined, isError: true };
    render(<MeetingAddress meetingId="m1" part="minutes" />);
    expect(state.replace).toHaveBeenCalledWith("/meetings/m1?frapp_new=0");
  });
});
