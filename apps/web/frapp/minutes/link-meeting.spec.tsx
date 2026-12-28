import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NewMinutesRow } from "@repo/hooks/new-minutes";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { LinkMeeting } from "./link-meeting";

/**
 * Link a meeting's popover (#8302), over the real `useLinkMinutes` with its
 * reads and writes stood in: what a press sends and says, the step that
 * adds one to the calendar, and each state of the list. The hook's own
 * rules are `link-minutes.hook.spec.tsx` in `@repo/hooks`.
 */
const state = vi.hoisted(() => ({
  list: {} as Record<string, unknown>,
  permissions: ["events:create"] as string[],
  link: vi.fn(),
  unlink: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("@repo/ui/web/toast", async () => ({
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks/new-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/new-minutes")>()),
  useNewMinutes: () => state.list,
}));
vi.mock("@repo/hooks/use-meetings", () => ({
  useLinkMeetingEvent: () => ({ mutateAsync: state.link }),
  useUnlinkMeetingEvent: () => ({ mutateAsync: state.unlink }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => state.permissions,
}));
// The roles and roster Everyone is counted from (#8816).
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useRoles: () => ({ data: [] }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMembers: () => ({ data: [], isError: false }),
}));
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: [{ kind: "role", id: "r1", name: "Treasurer" }],
    nameOf: () => "Treasurer",
    loading: false,
    failed: false,
  }),
}));

const row = (n: number): NewMinutesRow => ({
  eventId: `e${n}`,
  name: `Meeting ${n}`,
  when: "Wednesday, December 16 at 8:00 PM",
  day: { month: "Dec", date: "16" },
  color: "sky",
  opening: null,
  mark: null,
  taken: false,
});
const meeting = {
  id: "m1",
  status: "draft",
  event_name: "Minutes",
  event_start_time: new Date(2026, 11, 16, 20, 5).toISOString(),
} as MeetingMinutes;

const openIt = async () => {
  render(<LinkMeeting meeting={meeting} />);
  await userEvent.click(screen.getByRole("button", { name: "Link a meeting" }));
  return within(screen.getByRole("dialog"));
};

beforeEach(() => {
  state.permissions = ["events:create"];
  state.list = {
    rows: [1, 2, 3, 4, 5, 6].map(row),
    failed: false,
    error: null,
    retrying: false,
    retry: vi.fn(),
    markTaken: vi.fn(),
  };
  state.link = vi.fn(async () => ({}));
  state.unlink = vi.fn(async () => ({}));
  state.toast.mockReset();
});
afterEach(cleanup);

describe("Link a meeting", () => {
  it("links the one pressed, closes, and offers Undo", async () => {
    const popover = await openIt();
    expect(popover.queryByText("Meeting 6")).toBeNull();
    await userEvent.click(popover.getByRole("button", { name: "Show older" }));
    await userEvent.click(popover.getByRole("button", { name: /^Meeting 6/ }));
    expect(state.link).toHaveBeenCalledWith({
      id: "m1",
      body: { event_id: "e6" },
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    const said = state.toast.mock.calls[0]?.[0];
    expect(said).toMatchObject({
      line: "Linked to Meeting 6",
      action: { label: "Undo" },
    });
    said.action.onAction();
    expect(state.unlink).toHaveBeenCalledWith("m1");
  });

  it("adds a new meeting from its second step, once it has a name", async () => {
    const popover = await openIt();
    await userEvent.click(
      popover.getByRole("button", { name: "Add it to the calendar" }),
    );
    const add = popover.getByRole("button", { name: "Add and link" });
    expect(add.getAttribute("aria-disabled")).toBe("true");
    await userEvent.type(
      popover.getByLabelText("Name"),
      "Budget huddle{Enter}",
    );
    expect(state.link).toHaveBeenCalledTimes(1);
    expect(state.link.mock.calls[0]?.[0].body.new_event.name).toBe(
      "Budget huddle",
    );
  });

  it("goes back to the list with what was typed kept", async () => {
    const popover = await openIt();
    const toAdd = () =>
      userEvent.click(
        popover.getByRole("button", { name: "Add it to the calendar" }),
      );
    await toAdd();
    await userEvent.type(popover.getByLabelText("Name"), "Budget");
    await userEvent.click(
      popover.getByRole("button", { name: "Back to the list" }),
    );
    expect(popover.getByText("Meeting 1")).toBeTruthy();
    await toAdd();
    expect((popover.getByLabelText("Name") as HTMLInputElement).value).toBe(
      "Budget",
    );
  });

  it("says when there is nothing to link, and hides adding from who can't", async () => {
    state.permissions = [];
    state.list = { ...state.list, rows: [] };
    const popover = await openIt();
    expect(
      popover.getByText("No recent meetings without minutes"),
    ).toBeTruthy();
    expect(popover.queryByText("Add it to the calendar")).toBeNull();
  });

  it("offers a retry when the meetings didn't load", async () => {
    const retry = vi.fn();
    state.list = {
      ...state.list,
      rows: null,
      failed: true,
      error: { status: 500 },
      retry,
    };
    const popover = await openIt();
    await userEvent.click(popover.getByRole("button", { name: /Try again/ }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
