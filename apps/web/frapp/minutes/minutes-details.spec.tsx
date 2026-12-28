import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MeetingMinutes } from "@repo/hooks";
import { MinutesDetailsDialog } from "./minutes-details";

vi.mock("@repo/hooks/minutes-details", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/minutes-details")>();
  const React = await import("react");
  return {
    ...real,
    useMinutesDetailsForm: (meeting: MeetingMinutes) => {
      const stored = {
        name: meeting.event_name ?? "",
        day: "2026-12-20",
        start: "18:00",
        end: "19:00",
        type: meeting.meeting_type ?? "chapter",
        otherLabel: meeting.other_label ?? "",
      };
      const [draft, setDraft] = React.useState(stored);
      return {
        draft,
        stored,
        changed: JSON.stringify(draft) !== JSON.stringify(stored),
        problem: null,
        saving: false,
        eventFields: true,
        canEditEvent: true,
        timesShown: false,
        setName: (name: string) => setDraft((d) => ({ ...d, name })),
        setDay: vi.fn(),
        setStart: vi.fn(),
        setEnd: vi.fn(),
        setType: vi.fn(),
        setOtherLabel: vi.fn(),
        submit: vi.fn(async () => undefined),
      };
    },
  };
});
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(vi.fn()),
}));

afterEach(cleanup);

const MEETING = {
  id: "m1",
  event_id: "e1",
  event_name: "Chapter",
  meeting_type: "chapter",
  other_label: null,
} as unknown as MeetingMinutes;

describe("MinutesDetailsDialog", () => {
  it("closes on Escape when untouched and asks before discarding an edited name", async () => {
    const onClose = vi.fn();
    render(<MinutesDetailsDialog meeting={MEETING} onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    onClose.mockReset();
    await userEvent.type(screen.getByRole("textbox"), " Weekly");
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });
});
