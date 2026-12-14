import { describe, expect, it } from "vitest";
import {
  minutesNotesLayout,
  minutesSummarySections,
  minutesTabs,
  minutesTasksCount,
  minutesYours,
} from "@repo/validation";
import type { MeetingMinutes } from "./use-meetings";

/**
 * `@repo/validation/minutes-tabs` read against the API's own type: the
 * validation package can't import the SDK (the SDK depends on it), so the
 * check that a `MeetingDto` goes straight into the tab rules lives here.
 */
const ME = "11111111-1111-4111-8111-111111111111";

const meeting: MeetingMinutes = {
  id: "m-1",
  event_id: "e-1",
  event_name: "Chapter meeting",
  event_start_time: "2026-11-29T23:48:00.000Z",
  event_end_time: "2026-11-30T00:48:00.000Z",
  meeting_type: "chapter",
  other_label: null,
  status: "posted",
  created_by: ME,
  posted_by: ME,
  posted_at: "2026-11-30T03:05:00.000Z",
  created_at: "2026-11-29T23:50:00.000Z",
  updated_at: "2026-11-30T03:05:00.000Z",
  updated_by: ME,
  readers_added: null,
  sections: ["tldr", "summary", "dates", "decisions", "action_items", "tabled"],
  content: {
    tldr: "- Housing forms are due Thursday",
    summary: "",
    announcements: "Composite retake Wednesday",
    decisions: [{ text: "Formal moves to February 20", vote: null }],
    action_items: [
      { text: "Submit your housing form", owner_user_id: ME, due_date: null },
    ],
    tabled: [],
    dates: [{ date: "2026-12-12", text: "Gift Exchange" }],
    officer_reports: "",
    old_business: "",
    new_business: "",
    discussion_log: "Housing\n- Forms due Thursday",
  },
  attendees: null,
  transcript: "Speaker 1: Welcome.",
  can_edit: false,
  can_delete: false,
};

describe("a MeetingDto under the minutes tabs", () => {
  it("goes into each tab rule as the API returns it", () => {
    expect(minutesTabs(meeting)).toHaveLength(4);
    expect(minutesSummarySections(meeting.sections, meeting.content)).toEqual([
      "tldr",
      "dates",
    ]);
    const notes = minutesNotesLayout(
      meeting.sections,
      meeting.content,
      meeting.transcript !== null,
    );
    expect(notes.open).toEqual(["decisions"]);
    expect(notes.rows.map((row) => row.key)).toEqual([
      "announcements",
      "discussion_log",
      "transcript",
    ]);
    expect(minutesTasksCount(meeting.content)).toBe(1);
    expect(minutesYours(meeting.content.action_items, ME)).toHaveLength(1);
  });

  it("has no tabs while a draft", () => {
    expect(minutesTabs({ ...meeting, status: "draft" })).toEqual([]);
  });
});
