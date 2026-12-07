import { CALENDAR_KIND_HUE } from "@repo/hooks/activity-agenda";
import { eventInvitees } from "@repo/validation";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { chapterSubscription } from "@/tests/chapter-subscription";

const {
  mockCurrentChapter,
  mockToast,
  eventQueryState,
  mockOffline,
  permissionsState,
  realtimeCalls,
  deleteMutate,
} = vi.hoisted(() => ({
  deleteMutate: vi.fn(),
  eventQueryState: {
    isLoading: false,
    isError: false,
    error: undefined as unknown,
    data: undefined as unknown,
  },
  mockOffline: { value: false },
  mockCurrentChapter: vi.fn(),
  mockToast: vi.fn(),
  // What `useMyPermissions` answers: the viewer's permissions, or `undefined`
  // while the read is still in flight.
  permissionsState: {
    value: ["billing:manage"] as string[] | undefined,
    // How the read stands when `value` is undefined.
    fetchStatus: "fetching" as "fetching" | "paused" | "idle",
    isError: false,
  },
  realtimeCalls: [] as {
    table: string;
    scopeId: string;
    enabled?: boolean;
    invalidate?: readonly (readonly unknown[])[];
  }[],
}));

// usingPreviewData renders from the `event` prop and gates out AttendancePanel;
// stub the live hooks so the sheet renders without a query client / API.
vi.mock("@repo/hooks", async (importOriginal) => ({
  useRoleTiers: () => ({ data: [], isSuccess: true }),
  // The event's Now pill (#5777) runs for real.
  eventNowPill: (await importOriginal<typeof import("@repo/hooks")>())
    .eventNowPill,
  // The roster's pure rules (counts, the people shown) run for real.
  ...(await import("@repo/hooks/event-roster")),
  useNow: () => Date.now(),
  useEvent: () => ({
    data: eventQueryState.data,
    isLoading: eventQueryState.isLoading,
    isError: eventQueryState.isError,
    error: eventQueryState.error,
  }),
  useDeleteEvent: () => ({ mutateAsync: deleteMutate, isPending: false }),
  useRoles: () => ({ data: [{ id: "r1", name: "Exec" }], isError: false }),
  // Edit and Delete both hit paid-ops event routes, so the sheet reads the
  // chapter's subscription now (#841). Existing cases default to active.
  useCurrentChapter: () => mockCurrentChapter(),
  useMyPermissions: () => ({
    data:
      permissionsState.value === undefined
        ? undefined
        : { permissions: permissionsState.value },
    isPending: permissionsState.value === undefined,
    isError: permissionsState.value === undefined && permissionsState.isError,
    fetchStatus:
      permissionsState.value === undefined
        ? permissionsState.fetchStatus
        : "idle",
    refetch: vi.fn(),
  }),
  useActiveChapterId: () => "chap-1",
  // The invite list behind Who's coming and its headcount (#5853 thread).
  useMembers: () => ({ data: membersState.value }),
  useEventInvitees: (audience: Parameters<typeof eventInvitees>[0]) =>
    eventInvitees(audience, membersState.value),
  useRequiredOfViewer: () => () => excuseState.required,
  useViewerUserId: () => excuseState.viewerId,
}));

const membersState = vi.hoisted(() => ({
  value: [
    { user_id: "u-1", display_name: "Ava Brooks", role_ids: ["r1"] },
    { user_id: "u-2", display_name: "Marcus Lee", role_ids: [] },
  ] as { user_id: string; display_name: string; role_ids: string[] }[],
}));

// Excuses (#3735): the blocks have their own spec (`event-excuses.spec.tsx`);
// here, only whether the sheet mounts them.
const excuseState = vi.hoisted(() => ({
  required: false,
  viewerId: null as string | null,
}));
vi.mock("@/components/events/event-excuses", () => ({
  MyExcuse: ({ required }: { required: boolean }) => (
    <div data-testid="my-excuse" data-required={String(required)} />
  ),
  ExcuseReview: () => <div data-testid="excuse-review" />,
}));

vi.mock("@/lib/providers/network-provider", async () => {
  const { networkMock } = await import("@/tests/network");
  return networkMock(mockOffline);
});

vi.mock("@/lib/realtime/use-realtime-table", () => ({
  useRealtimeTable: (options: {
    table: string;
    scopeId: string;
    enabled?: boolean;
  }) => {
    realtimeCalls.push(options);
  },
}));

vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (selector: (s: { activeChapterId: string }) => unknown) =>
    selector({ activeChapterId: "chap-1" }),
}));

vi.mock("@/lib/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

// The agenda and attachments have their own spec (`event-agenda.spec.tsx`);
// here, what the sheet hands them (#4934).
vi.mock("@/components/events/event-agenda", () => ({
  EventMeetingLists: ({
    lists,
    canEdit,
    checkOffOpen,
    documentsOn,
  }: {
    lists: { agenda: { text: string }[]; attachments: { title: string }[] };
    canEdit: boolean;
    checkOffOpen?: boolean;
    documentsOn: boolean | null;
  }) => (
    <div
      data-testid="event-lists"
      data-can-edit={String(canEdit)}
      data-check-off={String(checkOffOpen)}
      data-documents={String(documentsOn)}
      data-agenda={lists.agenda.map((item) => item.text).join("|")}
      data-attachments={lists.attachments.map((item) => item.title).join("|")}
    />
  ),
}));

// The minutes entry has its own spec (`event-minutes.spec.tsx`).
vi.mock("@/components/meetings/event-minutes", () => ({
  EventMinutes: () => null,
}));
vi.mock("@repo/hooks/chapter-gates", () => ({
  useMeetingsOn: () => false,
}));

vi.mock("@/components/events/attendance-panel", () => ({
  AttendancePanel: () => <div data-testid="attendance-roster" />,
}));

vi.mock("@/components/events/my-check-in", async (importOriginal) => ({
  // The zone rule stays real: the sheet's zone tests read through it.
  checkInZoneState: (
    await importOriginal<typeof import("@/components/events/my-check-in")>()
  ).checkInZoneState,
  MyCheckIn: ({
    zone,
    eventUnavailable,
    eventPending,
    shape,
  }: {
    zone: string;
    eventUnavailable?: boolean;
    eventPending?: boolean;
    shape?: { timing?: string | null; start_date?: string | null };
  }) => (
    <div
      data-testid="my-check-in"
      data-zone={zone}
      data-timing={shape?.timing ?? ""}
      data-start-date={shape?.start_date ?? ""}
      data-unavailable={String(Boolean(eventUnavailable))}
      data-pending={String(Boolean(eventPending))}
    />
  ),
}));

import { EventDetailSheet } from "./event-detail-sheet";

const baseEvent = {
  id: "e1",
  name: "Exec Sync",
  start_time: "2026-07-01T18:00:00.000Z",
  end_time: "2026-07-01T19:00:00.000Z",
};

// On now: check-in is open, so the page shows the check-in zone and, for an
// officer, the roster (`eventPagePhase`). `baseEvent` is long over.
const liveEvent = {
  ...baseEvent,
  start_time: new Date(Date.now() - 10 * 60_000).toISOString(),
  end_time: new Date(Date.now() + 50 * 60_000).toISOString(),
};

/** Opens the header's ⋯, where Delete lives (rulebook § Page layout). */
async function openMore(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /^More for / }));
}

const chapter = chapterSubscription(mockCurrentChapter);

beforeEach(() => {
  chapter.active();
  mockToast.mockReset();
  permissionsState.value = ["billing:manage"];
  permissionsState.fetchStatus = "fetching";
  permissionsState.isError = false;
  realtimeCalls.length = 0;
  mockOffline.value = false;
  excuseState.required = false;
  excuseState.viewerId = null;
  Object.assign(eventQueryState, {
    isLoading: false,
    isError: false,
    error: undefined,
    data: undefined,
  });
});

describe("EventDetailSheet who's coming", () => {
  it("names each role set apart, with its answer", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{
          ...baseEvent,
          required_role_ids: ["r1"],
          others_invited: false,
        }}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    // The form's own words for it (`describeAttendance`), in its row.
    expect(screen.getByText("Who's coming")).toBeInTheDocument();
    expect(screen.getByText(/^Exec required/)).toBeInTheDocument();
  });

  it("says the default alone when no role is set apart", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{ ...baseEvent, required_role_ids: [] }}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    expect(screen.getByText("Optional for everyone")).toBeInTheDocument();
  });
});

describe("EventDetailSheet series", () => {
  const series = [
    baseEvent,
    {
      ...baseEvent,
      id: "e2",
      start_time: "2026-07-08T18:00:00.000Z",
      end_time: "2026-07-08T19:00:00.000Z",
    },
    {
      ...baseEvent,
      id: "e3",
      start_time: "2026-07-15T18:00:00.000Z",
      end_time: "2026-07-15T19:00:00.000Z",
    },
  ];

  it("links the series' next meeting rather than listing every date", async () => {
    const user = userEvent.setup();
    const onSelectOccurrence = vi.fn();
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{ ...baseEvent, recurrence_rule: "WEEKLY" }}
        series={series}
        onSelectOccurrence={onSelectOccurrence}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    // Paul 2026-11-19: "don't need to see all the upcoming series events".
    expect(screen.queryByText("Upcoming in this series")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Next / }));
    expect(onSelectOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ id: "e2" }),
    );
  });

  it("offers no next meeting from the series' last one", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{ ...series[2]!, recurrence_rule: "WEEKLY" }}
        series={series}
        onSelectOccurrence={() => {}}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );
    expect(screen.queryByRole("button", { name: /^Next / })).toBeNull();
  });

  it("badges a generated meeting with the series' rule it was handed", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        // A generated meeting: no rule of its own.
        event={{ ...baseEvent, recurrence_rule: null, parent_event_id: "h" }}
        series={series}
        seriesRule="WEEKLY"
        onSelectOccurrence={() => {}}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    expect(screen.getByText("Weekly")).toBeInTheDocument();
  });

  it("shows no series block for a one-time event", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={baseEvent}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    expect(screen.queryByText("Upcoming in this series")).toBeNull();
  });
});

describe("EventDetailSheet meeting minutes", () => {
  it("labels the notes field as meeting minutes, not internal notes", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{ ...baseEvent, notes: "Line one\nLine two" }}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    expect(screen.getByText("Meeting minutes")).toBeInTheDocument();
    expect(screen.queryByText("Internal notes")).not.toBeInTheDocument();
  });

  it("preserves line breaks members typed instead of collapsing them", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{ ...baseEvent, notes: "Line one\nLine two" }}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    // The sheet renders into a Radix portal on `document.body`, and RTL's
    // `getByText` normalizes whitespace (collapsing the newline) — which
    // would pass even if the markup dropped it — so read the raw node.
    const minutes = document.body.querySelector("p.whitespace-pre-wrap");
    expect(minutes).not.toBeNull();
    expect(minutes?.textContent).toBe("Line one\nLine two");
  });

  it("preserves line breaks in the description too, same as minutes", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{ ...baseEvent, description: "Agenda one\nAgenda two" }}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    // Description renders before minutes in the sheet, so it's the first
    // whitespace-pre-wrap paragraph.
    const [description] = document.body.querySelectorAll(
      "p.whitespace-pre-wrap",
    );
    expect(description?.textContent).toBe("Agenda one\nAgenda two");
  });

  it("renders no minutes section when the event has none", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={baseEvent}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    expect(screen.queryByText("Meeting minutes")).not.toBeInTheDocument();
  });
});

describe("EventDetailSheet subscription gating", () => {
  // `DELETE /v1/events/:id` and the `PATCH` behind Edit are both paid-ops.
  // Edit is gated here, not only inside the editor dialog, because this button
  // is the trigger for that flow (§5 rule 1).
  function renderSheet() {
    return render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={baseEvent}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );
  }

  it("disables edit and delete and names the blocker on a lapsed chapter", async () => {
    const user = userEvent.setup();
    chapter.incomplete();
    renderSheet();

    expect(screen.getByRole("button", { name: /edit event/i })).toBeDisabled();
    await openMore(user);
    expect(
      screen.getByRole("menuitem", { name: /delete event/i }),
    ).toHaveAttribute("data-disabled");
    expect(screen.getByText(/subscription is not active/i)).toBeInTheDocument();
  });

  it("leaves both alone on an active chapter", () => {
    chapter.active();
    renderSheet();

    expect(screen.getByRole("button", { name: /edit event/i })).toBeEnabled();
    // Delete is not asserted enabled here: `usingPreviewData` already disables
    // it via `canMutate`, independently of the subscription gate. Asserting it
    // would pass for the wrong reason in every branch of this describe.
    //
    // Asserting the copy rather than `role="status"`: this sheet renders its own
    // status-role node for the live-event fetch, so the role alone is ambiguous.
    expect(
      screen.queryByText(/subscription is not active/i),
    ).not.toBeInTheDocument();
  });

  it("fails open when the chapter record cannot be read", () => {
    chapter.unreadable();
    renderSheet();

    expect(screen.getByRole("button", { name: /edit event/i })).toBeEnabled();
  });

  it("blocks paid-ops event writes immediately on past_due, grace or not", () => {
    chapter.pastDue();
    renderSheet();

    expect(screen.getByRole("button", { name: /edit event/i })).toBeDisabled();
    expect(screen.getByText(/past due/i)).toBeInTheDocument();
  });
});

describe("EventDetailSheet header actions", () => {
  // components.md § Chrome weight: an object's actions are icons in its
  // header beside the close, not worded buttons opening the body.
  it("draws Edit as a named icon, and Delete behind the ⋯", async () => {
    const user = userEvent.setup();
    chapter.active();
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={baseEvent}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    const edit = screen.getByRole("button", { name: "Edit event" });
    expect(edit).toHaveTextContent(/^$/);
    expect(edit).toHaveAttribute("title", "Edit event");
    // Destructive, so never on its own in the header.
    expect(screen.queryByRole("button", { name: "Delete event" })).toBeNull();
    await openMore(user);
    expect(
      screen.getByRole("menuitem", { name: "Delete event" }),
    ).toBeInTheDocument();
    // The .ics export was withdrawn until calendar sync ships (#3708).
    expect(
      screen.queryByRole("button", { name: /add to calendar/i }),
    ).toBeNull();
  });
});

describe("EventDetailSheet check-in zone", () => {
  it("names the zone, never its corner count, when one is set", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{
          ...liveEvent,
          check_in_zone: [
            { lat: 1, lng: 2 },
            { lat: 3, lng: 4 },
            { lat: 5, lng: 6 },
            { lat: 7, lng: 8 },
          ],
          check_in_zone_name: "Great Hall",
        }}
        onRequestEdit={() => {}}
        onEventDeleted={async () => {}}
      />,
    );

    expect(
      screen.getByText("Check in from inside the Great Hall zone."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/4 points/)).not.toBeInTheDocument();
  });

  it("says check-in is unrestricted when no zone is set", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={liveEvent}
        onRequestEdit={() => {}}
        onEventDeleted={async () => {}}
      />,
    );

    expect(screen.getByText(/can check in from anywhere/)).toBeInTheDocument();
  });

  // A 2-point polygon fails `isValidZone` server-side, which fails closed and
  // rejects every check-in. Reporting that as "no zone" would tell the officer
  // the exact opposite of what members hit.
  it("warns rather than reporting no zone when the polygon is malformed", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{
          ...liveEvent,
          check_in_zone: [
            { lat: 1, lng: 2 },
            { lat: 3, lng: 4 },
          ],
        }}
        onRequestEdit={() => {}}
        onEventDeleted={async () => {}}
      />,
    );

    expect(screen.getByText(/zone is incomplete/)).toBeInTheDocument();
    expect(screen.queryByText(/can check in from anywhere/)).toBeNull();
  });
});

describe("EventDetailSheet zone validity mirrors the server", () => {
  // isValidZone requires EVERY entry to be a finite pair, not just three of
  // them. Counting only the good points would report a working zone for a
  // polygon the server rejects outright.
  it("warns on a zone with three good points and two malformed ones", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{
          ...liveEvent,
          check_in_zone: [
            { lat: 1, lng: 2 },
            { lat: 3, lng: 4 },
            { lat: 5, lng: 6 },
            { lat: "nope", lng: 8 },
            { lat: 9 },
          ],
          check_in_zone_name: "Great Hall",
        }}
        onRequestEdit={() => {}}
        onEventDeleted={async () => {}}
      />,
    );

    expect(screen.getByText(/zone is incomplete/)).toBeInTheDocument();
    expect(screen.queryByText(/3 points/)).toBeNull();
    expect(screen.queryByText(/can check in from anywhere/)).toBeNull();
  });
});

describe("EventDetailSheet schedule and policy", () => {
  function renderSheet(event: Record<string, unknown>) {
    return render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={event}
        onRequestEdit={() => {}}
        onEventDeleted={async () => {}}
      />,
    );
  }

  it("states the when on one line, in the house shape", () => {
    renderSheet({
      ...baseEvent,
      start_time: new Date(2026, 6, 1, 17, 0).toISOString(),
      end_time: new Date(2026, 6, 1, 19, 0).toISOString(),
    });

    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).not.toMatch(/Starts:|Ends:/);
    expect(dialog.textContent).not.toMatch(/:\d\d:\d\d/);
    expect(screen.getByText(/· 5:00\s?– 7:00\sPM$/)).toBeInTheDocument();
  });

  it("wears the events kind mark, and a Required chip when it requires the viewer (#5560)", () => {
    excuseState.required = true;
    const { unmount } = renderSheet(baseEvent);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByTestId("event-kind-mark")).toHaveAttribute(
      "data-hue",
      CALENDAR_KIND_HUE.events,
    );
    expect(within(dialog).getByText("Required")).toBeInTheDocument();
    unmount();

    excuseState.required = false;
    renderSheet(baseEvent);
    expect(
      within(screen.getByRole("dialog")).queryByText("Required"),
    ).toBeNull();
  });

  it("names the cadence in words and draws nothing for a one-time event", () => {
    const { unmount } = renderSheet({
      ...baseEvent,
      recurrence_rule: "BIWEEKLY",
    });
    expect(screen.getByText("Bi-weekly")).toBeInTheDocument();
    expect(screen.queryByText("BIWEEKLY")).toBeNull();
    unmount();

    renderSheet(baseEvent);
    expect(screen.queryByText("One-time")).toBeNull();
  });

  it("drops a location or point value the event does not have", () => {
    renderSheet(baseEvent);

    const text = screen.getByRole("dialog").textContent ?? "";
    expect(text).not.toMatch(/TBD|0 points|point\(s\)/);
  });

  it("carries no description narrating the sheet", () => {
    renderSheet(baseEvent);

    expect(screen.queryByText(/review scheduling details/i)).toBeNull();
    expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-describedby");
  });
});

describe("EventDetailSheet loading", () => {
  it("draws a skeleton and one screen-reader status line, not a spinner with a caption (components.md §10)", () => {
    eventQueryState.isLoading = true;
    try {
      render(
        <EventDetailSheet
          open
          onOpenChange={() => {}}
          usingPreviewData={false}
          event={baseEvent}
          onRequestEdit={() => {}}
          onEventDeleted={() => {}}
        />,
      );
      const status = screen
        .getAllByRole("status")
        .find((node) => node.textContent === "Loading event details");
      expect(status).toBeDefined();
      expect(status).toHaveClass("sr-only");
    } finally {
      eventQueryState.isLoading = false;
    }
  });
});

describe("EventDetailSheet required badge", () => {
  // A status, so danger as the events list and mobile draw it, never the
  // chapter accent (components.md §5).
  it("says required-for-everyone in words", () => {
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{ ...baseEvent, is_mandatory: true }}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );
    // Said in Who's coming's row, in the form's words.
    expect(screen.getByText("Required for everyone")).toBeInTheDocument();
  });
});

describe("EventDetailSheet preview", () => {
  it("mounts no live check-in, roster or subscription for preview data", () => {
    permissionsState.value = ["members:view", "events:update"];
    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={baseEvent}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );

    expect(screen.queryByTestId("my-check-in")).toBeNull();
    expect(screen.queryByTestId("attendance-roster")).toBeNull();
    expect(realtimeCalls.every((call) => call.enabled === false)).toBe(true);
  });
});

describe("EventDetailSheet for a live event, by role (#3855)", () => {
  function renderLive(event: Record<string, unknown> = baseEvent, open = true) {
    return render(
      <EventDetailSheet
        open={open}
        onOpenChange={() => {}}
        usingPreviewData={false}
        event={event}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );
  }

  it("gives a member their own check-in, and never mounts the officer roster", () => {
    permissionsState.value = ["members:view"];
    renderLive();

    expect(screen.getByTestId("my-check-in")).toBeInTheDocument();
    // Mounted, the roster's `events:update` read 403s into "Your role can't
    // do this" on the member's sheet.
    expect(screen.queryByTestId("attendance-roster")).toBeNull();
    expect(screen.queryByRole("button", { name: "Take roll call" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit event" })).toBeNull();
    // Delete lives in the header's ⋯, which only an `events:delete`
    // holder gets.
    expect(screen.queryByRole("button", { name: /^More for / })).toBeNull();
  });

  it("tells a member on a lapsed chapter nothing about editing events", () => {
    chapter.incomplete();
    permissionsState.value = ["members:view"];
    renderLive();

    expect(
      screen.queryByText(/subscription is not active/i),
    ).not.toBeInTheDocument();
  });

  it("subscribes every viewer to the event's attendance pings", () => {
    // The member's own row refreshes from it too, so it can't live in the
    // officer-only roster any more.
    permissionsState.value = ["members:view"];
    renderLive();

    expect(realtimeCalls).toContainEqual(
      expect.objectContaining({
        table: "event_attendance",
        scopeId: "e1",
        enabled: true,
        // The roster and the member's own row both live under
        // ["attendance", eventId]; the event's own read under its chapter.
        invalidate: [
          ["attendance", "e1"],
          ["events", "chap-1", "e1"],
        ],
      }),
    );
  });

  it("hides the header actions when the permissions read fails online", () => {
    // `<Can>`'s rule: a failure while connected is a denial, not a guess.
    permissionsState.value = undefined;
    permissionsState.isError = true;
    permissionsState.fetchStatus = "idle";
    renderLive();

    expect(screen.queryByRole("button", { name: "Edit event" })).toBeNull();
    // Delete lives in the header's ⋯, which only an `events:delete`
    // holder gets.
    expect(screen.queryByRole("button", { name: /^More for / })).toBeNull();
  });

  it("keeps them when the permissions read failed offline", () => {
    mockOffline.value = true;
    permissionsState.value = undefined;
    permissionsState.isError = true;
    permissionsState.fetchStatus = "idle";
    renderLive();

    expect(
      screen.getByRole("button", { name: "Edit event" }),
    ).toBeInTheDocument();
  });

  it("drops the subscription while the sheet is closed", () => {
    permissionsState.value = ["members:view"];
    renderLive(baseEvent, false);

    expect(
      realtimeCalls.some(
        (call) => call.table === "event_attendance" && call.enabled,
      ),
    ).toBe(false);
  });

  it("tells the check-in block the event is gone on a 404", () => {
    permissionsState.value = ["members:view"];
    eventQueryState.isError = true;
    eventQueryState.error = { statusCode: 404 };
    eventQueryState.data = { ...baseEvent };
    renderLive();

    expect(screen.getByTestId("my-check-in")).toHaveAttribute(
      "data-unavailable",
      "true",
    );
  });

  it("tells the check-in block the event is unavailable when it never loaded", () => {
    permissionsState.value = ["members:view"];
    eventQueryState.isError = true;
    eventQueryState.error = { statusCode: 500 };
    eventQueryState.data = undefined;
    renderLive();

    expect(screen.getByTestId("my-check-in")).toHaveAttribute(
      "data-unavailable",
      "true",
    );
  });

  // #4808: only the event's own read says whether an officer's code is needed.
  it("says to scan once the event's read says the code is required, and no zone line contradicts it", () => {
    permissionsState.value = ["members:view"];
    eventQueryState.data = {
      ...liveEvent,
      check_in_zone: null,
      check_in_needs_code: true,
    };
    renderLive(liveEvent);

    expect(screen.getByTestId("my-check-in")).toHaveAttribute(
      "data-zone",
      "code",
    );
    expect(screen.getByTestId("my-check-in")).toHaveAttribute(
      "data-pending",
      "false",
    );
    expect(
      screen.queryByText("No zone, so members can check in from anywhere"),
    ).toBeNull();
    expect(
      screen.getByText(/An officer's screen is showing the code/),
    ).toBeInTheDocument();
  });

  it("holds the check-in block until the event's own read lands", () => {
    permissionsState.value = ["members:view"];
    eventQueryState.isLoading = true;
    eventQueryState.data = undefined;
    renderLive();

    expect(screen.getByTestId("my-check-in")).toHaveAttribute(
      "data-pending",
      "true",
    );
  });

  it("keeps check-in through a failed refetch of an event it still holds", () => {
    // A throttled background refetch keeps its data; one 429 must not take
    // Check in away.
    permissionsState.value = ["members:view"];
    eventQueryState.isError = true;
    eventQueryState.error = { statusCode: 429 };
    eventQueryState.data = { ...baseEvent };
    renderLive();

    expect(screen.getByTestId("my-check-in")).toHaveAttribute(
      "data-unavailable",
      "false",
    );
  });

  it("keeps the header actions when permissions can't be answered offline", () => {
    // Hidden would say the role lacks them; nobody checked.
    permissionsState.value = undefined;
    permissionsState.fetchStatus = "paused";
    renderLive();

    expect(
      screen.getByRole("button", { name: "Edit event" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^More for / }),
    ).toBeInTheDocument();
  });

  it("gives an officer the roster and the header actions, as well as their own check-in", () => {
    permissionsState.value = ["members:view", "events:update", "events:delete"];
    renderLive();

    expect(screen.getByTestId("attendance-roster")).toBeInTheDocument();
    expect(screen.getByTestId("my-check-in")).toBeInTheDocument();
    // `baseEvent` is long over: the roll call is still there (#6288).
    expect(
      screen.getByRole("button", { name: "Take roll call" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Edit event" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^More for / }),
    ).toBeInTheDocument();
  });

  // Paul 2026-11-22: "why is the attendance fully out to see right off the
  // bat for an event a month in the future?"
  it("keeps the roster back until check-in opens, and lists who's coming instead", () => {
    permissionsState.value = ["members:view", "events:update"];
    renderLive({
      ...baseEvent,
      start_time: "2099-07-01T18:00:00.000Z",
      end_time: "2099-07-01T19:00:00.000Z",
    });

    expect(screen.queryByTestId("attendance-roster")).toBeNull();
    const people = screen.getByRole("region", { name: "Who's coming" });
    expect(within(people).getByText("Ava Brooks")).toBeInTheDocument();
    expect(within(people).getByText("Marcus Lee")).toBeInTheDocument();
  });

  it("gives an officer or chair who may only see who came the roster, without the roll call (#6068)", () => {
    permissionsState.value = ["members:view", "events:view_attendance"];
    eventQueryState.data = liveEvent;
    renderLive(liveEvent);

    // The panel itself keeps every write behind `events:update`
    // (`events-gating.spec.tsx`); here it mounts, and Take roll call doesn't.
    expect(screen.getByTestId("attendance-roster")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Take roll call" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit event" })).toBeNull();
  });

  it("gives an officer the roster while check-in is open, with check-in leading the page", () => {
    permissionsState.value = ["members:view", "events:update"];
    eventQueryState.data = liveEvent;
    renderLive(liveEvent);

    expect(screen.getByTestId("attendance-roster")).toBeInTheDocument();
    const checkIn = screen.getByTestId("my-check-in");
    // The roll call (#6288) sits where the check-in control does.
    expect(
      screen.getByRole("button", { name: "Take roll call" }),
    ).toBeInTheDocument();
    const when = screen.getByText("When");
    expect(
      Boolean(
        checkIn.compareDocumentPosition(when) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
  });

  it("puts check-in after the details before it opens", () => {
    const later = {
      ...baseEvent,
      start_time: "2099-07-01T18:00:00.000Z",
      end_time: "2099-07-01T19:00:00.000Z",
    };
    permissionsState.value = ["members:view"];
    eventQueryState.data = later;
    renderLive(later);

    const checkIn = screen.getByTestId("my-check-in");
    const when = screen.getByText("When");
    expect(
      Boolean(
        when.compareDocumentPosition(checkIn) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
  });

  it("counts only the people the event invites", () => {
    permissionsState.value = ["members:view"];
    renderLive({
      ...baseEvent,
      start_time: "2099-07-01T18:00:00.000Z",
      end_time: "2099-07-01T19:00:00.000Z",
      required_role_ids: ["r1"],
      others_invited: false,
    });

    // In the Who's coming row and atop the side list.
    expect(screen.getAllByText("1 person")).toHaveLength(2);
    const people = screen.getByRole("region", { name: "Who's coming" });
    expect(within(people).getByText("Ava Brooks")).toBeInTheDocument();
    expect(within(people).queryByText("Marcus Lee")).toBeNull();
  });

  it("reads details, then the agenda, then attendance (Paul 2026-11-19)", () => {
    permissionsState.value = ["members:view", "events:update"];
    renderLive();
    const details = screen.getByText("When");
    const agenda = screen.getByTestId("event-lists");
    const roster = screen.getByTestId("attendance-roster");
    const follows = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(details, agenda)).toBe(true);
    expect(follows(agenda, roster)).toBe(true);
  });

  it("lets the agenda be ticked off only once the meeting has started", () => {
    permissionsState.value = ["members:view", "events:update"];
    const { unmount } = renderLive();
    expect(screen.getByTestId("event-lists")).toHaveAttribute(
      "data-check-off",
      "true",
    );
    unmount();
    const later = {
      ...baseEvent,
      start_time: "2099-07-01T18:00:00.000Z",
      end_time: "2099-07-01T19:00:00.000Z",
    };
    eventQueryState.data = later;
    renderLive(later);
    expect(screen.getByTestId("event-lists")).toHaveAttribute(
      "data-check-off",
      "false",
    );
  });

  it("hands the meeting's agenda and attachments to their sections, editable only by an officer with a real answer (#4934)", () => {
    const withLists = {
      ...baseEvent,
      agenda: [{ id: "a1", text: "Treasurer report", done: false }, "junk"],
      attachments: [
        { id: "x1", kind: "link", url: "https://a.example", title: "Budget" },
        { id: "x2", kind: "link", url: "javascript:alert(1)", title: "Bad" },
      ],
    };
    eventQueryState.data = withLists;
    permissionsState.value = ["members:view"];
    const { unmount } = renderLive(withLists);
    const lists = () => screen.getByTestId("event-lists");
    expect(lists()).toHaveAttribute("data-agenda", "Treasurer report");
    // A link that isn't http or https is never handed on to be drawn.
    expect(lists()).toHaveAttribute("data-attachments", "Budget");
    expect(lists()).toHaveAttribute("data-can-edit", "false");
    unmount();

    permissionsState.value = ["members:view", "events:update"];
    const officer = renderLive(withLists);
    expect(lists()).toHaveAttribute("data-can-edit", "true");
    officer.unmount();

    // Unanswerable permissions keep the Edit icon, but not these writes.
    permissionsState.value = undefined;
    permissionsState.fetchStatus = "paused";
    renderLive(withLists);
    expect(lists()).toHaveAttribute("data-can-edit", "false");
  });

  it("splits Edit from Delete by their own permissions", () => {
    permissionsState.value = ["members:view", "events:update"];
    renderLive();

    expect(
      screen.getByRole("button", { name: "Edit event" }),
    ).toBeInTheDocument();
    // Delete lives in the header's ⋯, which only an `events:delete`
    // holder gets.
    expect(screen.queryByRole("button", { name: /^More for / })).toBeNull();
    // The roster is `events:update`'s, not `events:delete`'s.
    expect(screen.getByTestId("attendance-roster")).toBeInTheDocument();
  });

  it("holds the roster and the header actions back while permissions load", () => {
    permissionsState.value = undefined;
    renderLive();

    expect(screen.queryByTestId("attendance-roster")).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit event" })).toBeNull();
    expect(screen.getByTestId("my-check-in")).toBeInTheDocument();
  });

  it("tells the check-in block which zone the event has", () => {
    permissionsState.value = ["members:view"];
    const zone = [
      { lat: 1, lng: 2 },
      { lat: 3, lng: 4 },
      { lat: 5, lng: 6 },
    ];
    const { unmount } = renderLive({ ...baseEvent, check_in_zone: zone });
    expect(screen.getByTestId("my-check-in")).toHaveAttribute(
      "data-zone",
      "zone",
    );
    unmount();

    renderLive({ ...baseEvent, check_in_zone: zone.slice(0, 2) });
    expect(screen.getByTestId("my-check-in")).toHaveAttribute(
      "data-zone",
      "malformed",
    );
  });
});

describe("EventDetailSheet delete (#3667)", () => {
  // Still ahead, so a series delete would reach it.
  const upcoming = {
    ...baseEvent,
    start_time: "2099-07-01T18:00:00.000Z",
    end_time: "2099-07-01T19:00:00.000Z",
  };
  function renderLive(event: Record<string, unknown>) {
    permissionsState.value = ["events:delete", "members:view"];
    deleteMutate.mockReset();
    deleteMutate.mockResolvedValue(undefined);
    return render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData={false}
        event={event}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );
  }

  it("asks which events to delete from a repeating series", async () => {
    const user = userEvent.setup();
    renderLive({ ...upcoming, parent_event_id: "h1" });
    await openMore(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete event" }));
    expect(screen.getByText("Delete a repeating event")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "All upcoming events" }),
    );
    expect(deleteMutate).toHaveBeenCalledWith({ id: "e1", scope: "series" });
  });

  it("deletes only this one when asked", async () => {
    const user = userEvent.setup();
    renderLive({ ...upcoming, recurrence_rule: "WEEKLY" });
    await openMore(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete event" }));
    await user.click(screen.getByRole("button", { name: "This event only" }));
    expect(deleteMutate).toHaveBeenCalledWith({ id: "e1", scope: "instance" });
  });

  it("doesn't ask for a one-time event", async () => {
    const user = userEvent.setup();
    renderLive(upcoming);
    await openMore(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete event" }));
    expect(screen.queryByText("Delete a repeating event")).toBeNull();
    await user.click(
      within(
        screen.getByRole("dialog", { name: "Delete Exec Sync?" }),
      ).getByRole("button", { name: "Delete event" }),
    );
    expect(deleteMutate).toHaveBeenCalledWith({ id: "e1", scope: "instance" });
  });
});

describe("EventDetailSheet excuses (#3735)", () => {
  function renderLive(event: Record<string, unknown>) {
    return render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData={false}
        event={event}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );
  }

  it("hands the member's block whether the event requires them", () => {
    excuseState.required = true;
    renderLive(baseEvent);
    expect(screen.getByTestId("my-excuse")).toHaveAttribute(
      "data-required",
      "true",
    );
  });

  it("shows the Excuses list to the event's creator, and to no other member", () => {
    permissionsState.value = ["members:view"];
    excuseState.viewerId = "u-creator";
    renderLive({ ...baseEvent, created_by: "u-creator" });
    expect(screen.getByTestId("excuse-review")).toBeInTheDocument();
    cleanup();
    renderLive({ ...baseEvent, created_by: "someone-else" });
    expect(screen.queryByTestId("excuse-review")).toBeNull();
  });

  it("shows the Excuses list to an officer who can edit events", () => {
    permissionsState.value = ["events:update", "members:view"];
    renderLive({ ...baseEvent, created_by: "someone-else" });
    expect(screen.getByTestId("excuse-review")).toBeInTheDocument();
  });
});

describe("EventDetailSheet Now pill (#5777)", () => {
  it("says the event is on until its end, and nothing for one long over", () => {
    const { unmount } = render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={{
          ...baseEvent,
          start_time: new Date(Date.now() - 40 * 60_000).toISOString(),
          end_time: new Date(Date.now() + 20 * 60_000).toISOString(),
        }}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );
    expect(screen.getByTestId("event-now-pill")).toHaveTextContent(
      /^Now · until /,
    );
    unmount();

    render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData
        event={baseEvent}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );
    expect(screen.queryByTestId("event-now-pill")).toBeNull();
  });
});

describe("EventDetailSheet event shapes (#6098)", () => {
  function renderShaped(event: Record<string, unknown>) {
    return render(
      <EventDetailSheet
        open
        onOpenChange={() => {}}
        usingPreviewData={false}
        event={event}
        onRequestEdit={() => {}}
        onEventDeleted={() => {}}
      />,
    );
  }

  // Today, as the viewer's own day, so the event is on "now".
  const today = (() => {
    const at = new Date();
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  })();
  const midnight = new Date(`${today}T00:00`);
  const allDayToday = {
    id: "d1",
    name: "Service drive",
    timing: "all_day",
    start_date: today,
    end_date: null,
    start_time: midnight.toISOString(),
    end_time: new Date(midnight.getTime() + 86_400_000).toISOString(),
    point_value: 5,
  };

  it("reads an all-day event by its day, never its midnights, and is never on now", () => {
    renderShaped(allDayToday);
    expect(screen.getByText(/· All day$/)).toBeInTheDocument();
    expect(screen.queryByText(/12:00/)).toBeNull();
    expect(screen.queryByTestId("event-now-pill")).toBeNull();
    // It still takes attendance: check-in and points stay, and the check-in
    // row is handed the event's shape so it says its day (#6144).
    expect(screen.getByTestId("my-check-in")).toHaveAttribute(
      "data-timing",
      "all_day",
    );
    expect(screen.getByTestId("my-check-in")).toHaveAttribute(
      "data-start-date",
      today,
    );
    expect(screen.getByText("Points")).toBeInTheDocument();
  });

  it("badges a tentative event beside its name", () => {
    renderShaped({ ...baseEvent, is_tentative: true });
    expect(screen.getByText("Tentative")).toBeInTheDocument();
  });

  it("offers no check-in, points or excuses on a time-TBD event", () => {
    excuseState.required = true;
    renderShaped({ ...allDayToday, timing: "time_tbd" });
    expect(screen.getByText(/· Time TBD$/)).toBeInTheDocument();
    expect(screen.queryByTestId("my-check-in")).toBeNull();
    expect(screen.queryByText("Points")).toBeNull();
    expect(screen.queryByTestId("my-excuse")).toBeNull();
  });

  it("says a calendar-only event is on the calendar only, with no people or check-in", () => {
    permissionsState.value = ["events:update"];
    renderShaped({ ...liveEvent, calendar_only: true, point_value: 0 });
    expect(
      screen.getByText("On the calendar only for everyone"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("my-check-in")).toBeNull();
    expect(screen.queryByTestId("attendance-roster")).toBeNull();
    expect(screen.queryByTestId("excuse-review")).toBeNull();
    expect(screen.queryByRole("complementary", { name: "People" })).toBeNull();
    expect(screen.queryByTestId("event-now-pill")).toBeNull();
  });
});
