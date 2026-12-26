/**
 * `useLinkMinutes` (#8302): the meetings that can still take minutes, a
 * press that links at once with Undo, a meeting someone got to first, and
 * adding one to the calendar.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useLinkMinutes, type LinkMinutesNotice } from "./link-minutes";
import type { NewMinutesRow } from "./new-minutes";

const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  permissions: [] as string[],
  markTaken: vi.fn(),
  link: vi.fn(),
  unlink: vi.fn(),
}));

vi.mock("./new-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./new-minutes")>()),
  useNewMinutes: () => ({
    rows: state.rows,
    failed: false,
    error: null,
    retrying: false,
    retry: vi.fn(),
    markTaken: state.markTaken,
  }),
}));
vi.mock("./use-meetings", () => ({
  useLinkMeetingEvent: () => ({ mutateAsync: state.link }),
  useUnlinkMeetingEvent: () => ({ mutateAsync: state.unlink }),
}));
vi.mock("./use-user", () => ({
  usePermissionList: () => state.permissions,
}));
vi.mock("./use-roles", () => ({
  useRoles: () => ({
    data: [
      { id: "act", name: "Actives", system_key: "MEMBER" },
      { id: "alum", name: "Alumni", included_in_events: false },
    ],
  }),
}));
vi.mock("./use-members", () => ({
  useMembers: () => ({
    data: [
      { user_id: "u1", role_ids: ["act"] },
      { user_id: "u2", role_ids: ["act"] },
      { user_id: "u3", role_ids: ["alum"] },
    ],
    isError: false,
  }),
}));
vi.mock("./event-who-choices", () => ({
  useWhoChoices: () => ({
    choices: [
      { kind: "role", id: "tier:exec", name: "Exec" },
      { kind: "role", id: "r1", name: "Treasurer" },
      { kind: "person", id: "u1", name: "Jordan Park" },
    ],
    loading: false,
    nameOf: (_kind: string, id: string) => (id === "r1" ? "Treasurer" : id),
  }),
}));

const row = (n: number, more: Partial<NewMinutesRow> = {}): NewMinutesRow => ({
  eventId: `e${n}`,
  name: `Meeting ${n}`,
  day: { month: "Dec", date: "16" },
  when: "Wednesday at 8:00 PM",
  color: "plain",
  opening: null,
  mark: null,
  taken: false,
  ...more,
});

const draft = {
  id: "m1",
  status: "draft",
  event_name: "Minutes",
  event_start_time: new Date(2026, 11, 16, 20, 12).toISOString(),
} as const;

function open(over: Partial<Parameters<typeof useLinkMinutes>[0]> = {}) {
  const said: LinkMinutesNotice[] = [];
  const hook = renderHook(() =>
    useLinkMinutes({
      meeting: draft,
      say: (notice) => said.push(notice),
      ...over,
    }),
  );
  act(() => hook.result.current.setOpen(true));
  return { said, result: hook.result };
}

beforeEach(() => {
  state.rows = [1, 2, 3].map((n) => row(n));
  state.permissions = ["events:create"];
  state.markTaken = vi.fn();
  state.link = vi.fn(async () => ({}));
  state.unlink = vi.fn(async () => ({}));
});

describe("the list", () => {
  it("leaves out meetings that have minutes, and holds the rest past five", () => {
    state.rows = [
      row(1, { taken: true }),
      row(2, { opening: {} as NewMinutesRow["opening"] }),
      ...[3, 4, 5, 6, 7, 8].map((n) => row(n)),
    ];
    const { result } = open();
    expect(result.current.rows?.map((r) => r.eventId)).toEqual([
      "e3",
      "e4",
      "e5",
      "e6",
      "e7",
    ]);
    act(() => result.current.showOlder?.());
    expect(result.current.rows).toHaveLength(6);
    expect(result.current.showOlder).toBeNull();
  });

  it("offers a new meeting only to someone who can put one on the calendar", () => {
    state.permissions = [];
    expect(open().result.current.toAdd).toBeNull();
    state.permissions = ["meetings:record"];
    expect(open().result.current.toAdd).not.toBeNull();
  });
});

describe("a press", () => {
  it("links, closes, and its Undo unlinks", async () => {
    const onUndone = vi.fn();
    const { result, said } = open({ onUndone });
    await act(async () => result.current.pick(row(2)));
    expect(state.link).toHaveBeenCalledWith({
      id: "m1",
      body: { event_id: "e2" },
    });
    expect(result.current.open).toBe(false);
    expect(said[0]?.line).toBe("Linked to Meeting 2");
    await act(async () => said[0]?.undo?.());
    expect(state.unlink).toHaveBeenCalledWith("m1");
    expect(onUndone).toHaveBeenCalledTimes(1);
  });

  it("goes through the editor where one holds the minutes", async () => {
    const editor = {
      linkEvent: vi.fn(async () => ({}) as never),
      unlinkEvent: vi.fn(async () => ({}) as never),
    };
    const { result, said } = open({ editor });
    await act(async () => result.current.pick(row(1)));
    await act(async () => said[0]?.undo?.());
    expect(editor.linkEvent).toHaveBeenCalledWith({ event_id: "e1" });
    expect(editor.unlinkEvent).toHaveBeenCalledTimes(1);
    expect(state.link).not.toHaveBeenCalled();
  });

  it("sends one link for two presses", async () => {
    const { result } = open();
    await act(async () => {
      result.current.pick(row(1));
      result.current.pick(row(2));
    });
    expect(state.link).toHaveBeenCalledTimes(1);
  });

  it("says a meeting already has minutes, and stays open", async () => {
    state.link = vi.fn(async () => {
      throw { code: "meeting.already_started" };
    });
    const { result, said } = open();
    await act(async () => result.current.pick(row(1)));
    expect(state.markTaken).toHaveBeenCalledWith("e1");
    expect(said[0]).toMatchObject({
      line: "Meeting 1 already has minutes",
      failed: true,
    });
    expect(said[0]?.again).toBeUndefined();
    expect(result.current.open).toBe(true);
  });

  it("says when it or its Undo didn't land", async () => {
    state.link = vi.fn(async () => ({}));
    state.link.mockRejectedValueOnce({ statusCode: 500 });
    const failed = open();
    await act(async () => failed.result.current.pick(row(1)));
    expect(failed.said[0]).toMatchObject({
      line: "Couldn't link the meeting.",
      failed: true,
    });
    expect(failed.result.current.linking).toBe(false);
    await act(async () => failed.said[0]?.again?.());
    expect(state.link).toHaveBeenCalledTimes(2);
    expect(failed.said[1]?.line).toBe("Linked to Meeting 1");

    state.link = vi.fn(async () => ({}));
    state.unlink = vi.fn(async () => {
      throw { code: "meeting.link_settled" };
    });
    const late = open();
    await act(async () => late.result.current.pick(row(1)));
    await act(async () => late.said[0]?.undo?.());
    expect(late.said[1]?.line).toBe("Couldn't undo the link.");
    expect(late.said[1]?.failed).toBe(true);
  });

  it("tries a new meeting again as the form stands then", async () => {
    state.link = vi.fn(async () => ({}));
    state.link.mockRejectedValueOnce({ statusCode: 500 });
    const { result, said } = open();
    act(() => result.current.form.setName("Exec"));
    await act(async () => result.current.form.submit());
    act(() => result.current.form.setName("Exec board"));
    await act(async () => said[0]?.again?.());
    expect(state.link).toHaveBeenLastCalledWith({
      id: "m1",
      body: { new_event: expect.objectContaining({ name: "Exec board" }) },
    });
  });
});

describe("Add it to the calendar", () => {
  it("starts on the half hour the minutes were begun in, and waits for a name", async () => {
    const { result, said } = open();
    act(() => result.current.toAdd?.());
    const form = () => result.current.form;
    expect(form().draft).toMatchObject({
      name: "",
      date: "2026-12-16",
      startTime: "20:00",
      endTime: "21:00",
    });
    expect(form().unmet).toBe("Name the meeting first");
    act(() => form().submit());
    expect(state.link).not.toHaveBeenCalled();

    act(() => form().setName(" Budget huddle "));
    expect(form().unmet).toBeNull();
    await act(async () => form().submit());
    expect(state.link).toHaveBeenCalledWith({
      id: "m1",
      body: {
        new_event: {
          name: "Budget huddle",
          start_time: new Date(2026, 11, 16, 20).toISOString(),
          end_time: new Date(2026, 11, 16, 21).toISOString(),
        },
      },
    });
    expect(said[0]?.line).toBe("Linked to Budget huddle");
  });

  it("offers roles only, and invites the ones picked", async () => {
    const { result } = open();
    act(() => result.current.toAdd?.());
    expect(result.current.form.choices.map((c) => c.id)).toEqual(["r1"]);
    expect(result.current.form.invitedLine).toBe("Everyone");
    // Counted without whom the chapter leaves out of everyone (#8816).
    expect(result.current.form.everyone.label).toBe("Everyone 2");
    act(() => {
      result.current.form.setName("Budget huddle");
      result.current.form.toggleRole(result.current.form.choices[0]!, true);
    });
    expect(result.current.form.invitedLine).toBe("Treasurer");
    await act(async () => result.current.form.submit());
    expect(state.link.mock.calls[0]?.[0].body.new_event.role_ids).toEqual([
      "r1",
    ]);
  });

  it("keeps a deleted event's name and start for posted minutes", () => {
    const { result } = open({
      meeting: { ...draft, status: "posted", event_name: "Exec board" },
    });
    expect(result.current.form.draft).toMatchObject({
      name: "Exec board",
      startTime: "20:12",
    });
  });
});
