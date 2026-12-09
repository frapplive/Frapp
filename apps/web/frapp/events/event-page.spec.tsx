import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventPage as EventPageData } from "@repo/hooks/event-page";
import { EventPage } from "./event-page";

/**
 * The event page in the new look (3A6, #7005): the head, the live card, the
 * organizer's excuses and People switch, the member's Ask to be excused and
 * the excuse it leaves, and a gone event. What it says comes from
 * `useEventPage`, whose lines `event-page.spec.ts` in `@repo/hooks` holds.
 */

const state = vi.hoisted(() => ({
  page: { status: "loading" } as unknown,
  params: new URLSearchParams(),
  decide: vi.fn(),
  send: vi.fn(),
  edit: vi.fn(),
  withdraw: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  pushAddress: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push }),
  useSearchParams: () => state.params,
}));
vi.mock("@/lib/address/address", () => ({
  replaceAddress: state.replace,
  pushAddress: state.pushAddress,
  closeAddress: state.push,
  pushAddressHref: state.push,
}));
vi.mock("@repo/hooks/minutes-not-yet", () => ({
  useMinutesNotYet: () => ({ status: "hidden" }),
}));
// Minutes are `event-minutes.spec.tsx`'s; these events have none.
vi.mock("@repo/hooks/event-minutes", () => ({
  useEventMinutes: () => ({ status: "none" }),
  useMinutesPeople: () => null,
}));
// The agenda is `event-agenda.spec.tsx`'s; these events draw none.
vi.mock("@repo/hooks/event-agenda", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-agenda")>()),
  useEventAgenda: () => ({ visible: false }),
}));
vi.mock("@repo/hooks/event-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-page")>()),
  useEventPage: () => state.page,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useDecideEventExcuse: () => ({ mutate: state.decide, isPending: false }),
  useSendEventExcuse: () => ({ mutateAsync: state.send, isPending: false }),
  useEditEventExcuse: () => ({ mutateAsync: state.edit, isPending: false }),
  useWithdrawEventExcuse: () => ({ mutate: state.withdraw, isPending: false }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));

type Ready = Extract<EventPageData, { status: "ready" }>;

const person = (userId: string, came: boolean, excused = false) => ({
  userId,
  name: userId,
  avatarUrl: null,
  came,
  late: false,
  excused,
});

function ready(overrides: Partial<Ready> = {}): Ready {
  return {
    status: "ready",
    event: { id: "e1", name: "Chapter" } as Ready["event"],
    phase: "upcoming",
    type: { name: "Chapter meeting", color: null },
    required: true,
    when: "Sunday, December 6 · 6:48 – 7:48 PM",
    meta: "Every Sunday · 10 points",
    askSubtitle: "Chapter · Sunday, December 6 · 6:48 PM",
    canEdit: false,
    canTakeAttendance: false,
    attendanceAction: null,
    cameLine: null,
    live: null,
    excuses: null,
    myExcuse: { kind: "offer" },
    peopleFailed: null,
    people: {
      kind: "invitees",
      rows: [person("Ben Carver", false), person("Owen Park", false)],
      count: "2 people",
    },
    ...overrides,
  };
}

beforeEach(() => {
  state.params = new URLSearchParams();
  for (const fn of [
    state.decide,
    state.send,
    state.edit,
    state.withdraw,
    state.replace,
    state.push,
    state.pushAddress,
  ]) {
    fn.mockReset();
  }
});
afterEach(cleanup);

describe("the event page", () => {
  it("draws the head and Who's coming for a member before it starts", () => {
    state.page = ready();
    render(<EventPage eventId="e1" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Chapter" }),
    ).toBeTruthy();
    expect(screen.getByText("Chapter meeting")).toBeTruthy();
    expect(screen.getByText("Required")).toBeTruthy();
    expect(
      screen.getByText("Sunday, December 6 · 6:48 – 7:48 PM"),
    ).toBeTruthy();
    expect(screen.getByText("Every Sunday · 10 points")).toBeTruthy();
    expect(screen.getByText("Who's coming")).toBeTruthy();
    expect(screen.getByText("Owen Park")).toBeTruthy();
    // No Edit for a member, and no attendance yet.
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByText("Happening now")).toBeNull();
  });

  it("asks to be excused, Send grey until there is a reason", async () => {
    state.page = ready();
    state.send.mockResolvedValue({});
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Ask to be excused" }));
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Chapter · Sunday, December 6 · 6:48 PM"),
    ).toBeTruthy();
    const send = within(dialog).getByRole("button", { name: "Send" });
    await user.click(send);
    expect(state.send).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole("textbox"), "family thing");
    await user.click(send);
    expect(state.send).toHaveBeenCalledWith({
      eventId: "e1",
      reason: "family thing",
    });
  });

  it("opens the ask from a link's ?excuse=1, once", () => {
    state.page = ready();
    state.params = new URLSearchParams({ event: "e1", excuse: "1" });
    render(<EventPage eventId="e1" />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(state.replace).toHaveBeenCalledWith({ excuse: null });
  });

  it("shows a sent excuse with Edit and Withdraw", async () => {
    state.page = ready({
      myExcuse: {
        kind: "sent",
        status: "PENDING",
        title: "You asked to be excused",
        reason: "Family event out of town.",
        meta: "Sent today at 2:10 PM · Waiting on Tess Vaughn",
        detail: null,
        canEdit: true,
        canWithdraw: true,
      },
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("You asked to be excused")).toBeTruthy();
    expect(
      screen.getByText("Sent today at 2:10 PM · Waiting on Tess Vaughn"),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(state.withdraw).toHaveBeenCalledWith(
      { eventId: "e1" },
      expect.anything(),
    );
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("textbox")).toHaveProperty(
      "value",
      "Family event out of town.",
    );
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("gives the organizer the live card, the excuses and the People switch", async () => {
    state.page = ready({
      phase: "live",
      required: false,
      canEdit: true,
      canTakeAttendance: true,
      attendanceAction: "Take attendance",
      myExcuse: { kind: "none" },
      live: { title: "2 of 4 here", detail: "Until 7:48 PM · 1 excused" },
      excuses: {
        toDecide: 1,
        rows: [
          {
            userId: "u-devin",
            name: "Devin Okafor",
            status: "PENDING",
            meta: "Away for a family event · Sent Friday at 3:20 PM",
            decidable: true,
          },
          {
            userId: "u-sam",
            name: "Sam Whitlock",
            status: "APPROVED",
            meta: "At a conference · Approved by Tess Vaughn",
            decidable: false,
          },
        ],
      },
      people: {
        kind: "roster",
        count: "4 required",
        rows: [
          person("Marcus Hale", true),
          person("Jordan Ellis", true),
          person("Sam Whitlock", false, true),
          person("Ben Carver", false),
        ],
      },
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Happening now")).toBeTruthy();
    expect(screen.getByText("2 of 4 here")).toBeTruthy();
    expect(screen.getByText("1 to decide")).toBeTruthy();
    // Take attendance is the live card's one white button (#7006).
    await user.click(screen.getByRole("button", { name: "Take attendance" }));
    expect(state.pushAddress).toHaveBeenCalledWith({ attend: "1" });
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Ask to be excused" }),
    ).toBeNull();

    // Only the waiting excuse is decided here.
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(state.decide).toHaveBeenCalledWith(
      { eventId: "e1", userId: "u-devin", decision: "APPROVED" },
      expect.anything(),
    );

    expect(screen.getByText("4 required")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /Not here/ }));
    expect(screen.getByText("Ben Carver")).toBeTruthy();
    expect(screen.queryByText("Marcus Hale")).toBeNull();
    await user.click(screen.getByRole("radio", { name: /^Here/ }));
    expect(screen.getByText("Marcus Hale")).toBeTruthy();
    expect(screen.queryByText("Ben Carver")).toBeNull();
  });

  it("keeps Take attendance while the organizer's list is still loading", async () => {
    state.page = ready({
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: "Take attendance",
      live: null,
      people: null,
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Happening now")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Take attendance" }));
    expect(state.pushAddress).toHaveBeenCalledWith({ attend: "1" });
  });

  it("gives no attendance button to a member while it is on", () => {
    state.page = ready({
      phase: "live",
      live: { title: "You are not marked here yet", detail: "Until 7:48 PM" },
    });
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Happening now")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Take attendance" }),
    ).toBeNull();
  });

  it("gives whoever takes attendance Edit attendance after it, beside who came", async () => {
    state.page = ready({
      phase: "past",
      canTakeAttendance: true,
      attendanceAction: "Edit attendance",
      cameLine: "9 of 11 came",
      myExcuse: { kind: "none" },
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("9 of 11 came")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Edit attendance" }));
    expect(state.pushAddress).toHaveBeenCalledWith({ attend: "1" });
  });

  it("says when the people couldn't be read, with a retry", async () => {
    const retry = vi.fn();
    state.page = ready({
      people: null,
      peopleFailed: { retry, retrying: false },
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Couldn't load who's on this event")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Try again|Retry/ }));
    expect(retry).toHaveBeenCalled();
  });

  it("says a gone event isn't available", () => {
    state.page = { status: "gone" };
    render(<EventPage eventId="e1" />);
    expect(screen.getByText(/This event isn't available/)).toBeTruthy();
  });
});
