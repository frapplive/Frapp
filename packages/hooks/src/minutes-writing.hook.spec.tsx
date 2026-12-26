/**
 * `useMinutesWriting`: the minutes as they are written, on the meeting's page
 * and on their own, and the one change behind each press.
 */
import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  EMPTY_MEETING_CONTENT,
  type MeetingActionItem,
  type MeetingContent,
} from "@repo/validation";
import { minutesDecisionDraft, useMinutesWriting } from "./minutes-writing";

vi.mock("./use-now", () => ({
  useNow: () => new Date(2026, 11, 26, 12).getTime(),
}));
vi.mock("./use-user", () => ({ useViewerUserId: () => "me" }));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "tess" ? "Tess Vaughn" : null),
  }),
}));

const item = (over: Partial<MeetingActionItem>): MeetingActionItem => ({
  text: "Order chairs",
  owner_user_id: null,
  due_date: null,
  ...over,
});

function write(content: Partial<MeetingContent>, isDraft = true) {
  return renderHook(() => {
    const [held, setHeld] = useState<MeetingContent>({
      ...EMPTY_MEETING_CONTENT,
      ...content,
    });
    return useMinutesWriting({
      isDraft,
      draft: { meeting_type: "chapter", other_label: "", content: held },
      edit: (patch) => setHeld((was) => ({ ...was, ...patch })),
      addRow: (list) =>
        setHeld((was) => ({ ...was, [list]: [...was[list], { text: "" }] })),
    });
  }).result;
}

describe("useMinutesWriting", () => {
  it("changes one row of a list, or takes it away", () => {
    const result = write({
      decisions: [
        { text: "Raise dues", vote: null },
        { text: "Move formal", vote: null },
      ],
    });
    act(() => result.current.change("decisions", 1, { text: "Keep formal" }));
    act(() => result.current.change("decisions", 0, null));
    expect(result.current.content.decisions).toEqual([
      { text: "Keep formal", vote: null },
    ]);
  });

  it("names, dates and removes a task by its place, whatever is told between them", () => {
    const result = write({
      action_items: [
        item({
          text: "Tell Tess",
          tell: {
            message: "Bus at 8",
            to_user_id: "tess",
            to_channel_id: null,
          },
        }),
        item({}),
      ],
    });
    expect(result.current.items.tell.map((row) => row.index)).toEqual([0]);
    expect(result.current.items.waiting).toEqual({ tell: 0, tasks: 1 });
    act(() =>
      result.current.item.setWho(1, { kind: "people", userIds: ["tess"] }),
    );
    act(() => result.current.item.setDue(1, "2026-12-30"));
    expect(result.current.items.tasks[0]).toMatchObject({
      index: 1,
      whoLabel: "Tess Vaughn",
      due: "2026-12-30",
    });
    expect(result.current.items.waiting).toEqual({ tell: 0, tasks: 0 });
    act(() => result.current.item.makeTask(0));
    expect(result.current.items.tell).toEqual([]);
    act(() => result.current.item.remove(1));
    expect(result.current.items.tasks.map((row) => row.title)).toEqual([
      "Tell Tess",
    ]);
  });

  it("keeps a section open while its words are cleared to retype", () => {
    const result = write({ announcements: "Dues are Friday." });
    act(() => result.current.edit({ announcements: "" }));
    expect(result.current.isOpen("announcements")).toBe(true);
    expect(result.current.isOpen("discussion_log")).toBe(false);
  });

  it("keeps a message's card while its words are cleared to retype", () => {
    const result = write({
      action_items: [
        item({
          tell: { message: "Bus", to_user_id: "tess", to_channel_id: null },
        }),
      ],
    });
    act(() => result.current.item.tellWords(0, ""));
    expect(result.current.items.tell).toMatchObject([
      { index: 0, message: "" },
    ]);
    expect(result.current.items.tasks).toEqual([]);
  });

  it("shows no message to send on minutes already posted", () => {
    const result = write(
      {
        action_items: [
          item({
            tell: { message: "Bus", to_user_id: "tess", to_channel_id: null },
          }),
        ],
      },
      false,
    );
    expect(result.current.items.tell).toEqual([]);
    expect(result.current.items.tasks).toHaveLength(1);
  });

  it("keeps Tabled, Announcements and Discussion a row with Add until opened or holding words", () => {
    const result = write({ announcements: "Dues are open" });
    expect(result.current.closed.map((row) => row.title)).toEqual([
      "Tabled",
      "Discussion",
    ]);
    act(() => result.current.open("tabled"));
    expect(result.current.content.tabled).toHaveLength(1);
    act(() => result.current.open("discussion_log"));
    expect(result.current.closed).toEqual([]);
    // Emptied again, an opened part stays under whoever is writing it.
    act(() => result.current.change("tabled", 0, null));
    expect(result.current.isOpen("tabled")).toBe(true);
  });

  it("shows the dates it names, off the calendar until it posts", () => {
    const result = write({
      dates: [
        { date: "2027-01-02", text: "Retreat" },
        { date: "", text: "No day yet" },
      ],
    });
    expect(result.current.comingUp).toEqual([
      expect.objectContaining({ title: "Retreat", color: "plain" }),
    ]);
  });
});

describe("minutesDecisionDraft", () => {
  it("types a headline over its full text", () => {
    const split = minutesDecisionDraft({
      headline: "Raise dues",
      text: "Dues go to $80 from January.",
      vote: { for: 5, against: 1, abstain: 0 },
    });
    expect(split).toMatchObject({
      title: "Raise dues",
      body: "Dues go to $80 from January.",
      vote: "Passed 5 to 1",
    });
    expect(split.withTitle("Raise them")).toEqual({ headline: "Raise them" });
    // Emptied while it is retyped, it is still the headline.
    expect(
      minutesDecisionDraft({ headline: "", text: "Dues.", vote: null }),
    ).toMatchObject({ title: "", body: "Dues." });
  });

  it("types one line where that is all there is, never leaving an old headline over it", () => {
    const one = minutesDecisionDraft({ text: "Raise dues", vote: null });
    expect(one).toMatchObject({ title: "Raise dues", body: null });
    expect(one.withTitle("Keep dues")).toEqual({ text: "Keep dues" });
    expect(
      minutesDecisionDraft({
        headline: "Raise dues",
        text: "Raise dues",
        vote: null,
      }).withTitle("Keep dues"),
    ).toEqual({ headline: "Keep dues", text: "Keep dues" });
  });
});
