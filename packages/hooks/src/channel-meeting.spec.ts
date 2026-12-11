import { beforeEach, describe, expect, it } from "vitest";
import {
  CHANNEL_MEETING_WORDS,
  agendaItemOfMessage,
  agendaOfferFor,
  agendaTextFromMessage,
  canAddMessageToAgenda,
  channelMeetingLine,
  channelMeetingTitleLine,
  dismissAgendaOffer,
  messageReadsAsMeetingBusiness,
  resetAgendaOffersForTests,
  type ChannelMeetingEvent,
} from "./channel-meeting";

const NOW = new Date(2026, 11, 10, 12, 0);
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).toISOString();

const meeting = (over: Record<string, unknown> = {}) =>
  ({
    id: "e1",
    name: "Recording committee",
    start_time: at(11, 18, 30),
    end_time: at(11, 19, 30),
    agenda: [],
    ...over,
  }) as unknown as ChannelMeetingEvent;

const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  text: `Item ${id}`,
  done: false,
  ...over,
});

const message = (over: Record<string, unknown> = {}) => ({
  id: "m1",
  sender_id: "u-me",
  content: "Can we put the mic stands on the agenda?",
  created_at: new Date(NOW.getTime() - 60_000).toISOString(),
  ...over,
});

const offer = (
  msg = message(),
  event: ChannelMeetingEvent | null = meeting(),
  now = NOW,
) =>
  agendaOfferFor(msg, {
    meeting: event,
    viewerId: "u-me",
    now,
    dismissed: (id) => dismissedIds.has(id),
  });
const dismissedIds = new Set<string>();

beforeEach(() => {
  dismissedIds.clear();
  resetAgendaOffersForTests();
});

describe("a channel's next meeting, in words", () => {
  it("says when it starts and how much is on its agenda", () => {
    expect(channelMeetingLine(meeting(), NOW)).toBe("Tomorrow at 6:30 PM");
    expect(
      channelMeetingLine(meeting({ agenda: [item("a"), item("b")] }), NOW),
    ).toBe("Tomorrow at 6:30 PM · 2 on the agenda");
  });

  it("says it is happening, with what is checked off, while it runs", () => {
    const running = meeting({
      start_time: at(10, 11, 30),
      end_time: at(10, 13),
      agenda: [item("a", { done: true }), item("b")],
    });
    expect(channelMeetingLine(running, NOW)).toBe(
      "Happening now · 1 of 2 done",
    );
    expect(channelMeetingTitleLine(running, NOW)).toBe(
      CHANNEL_MEETING_WORDS.meetingNow,
    );
  });

  it("reads as one line under a phone's channel name", () => {
    expect(channelMeetingTitleLine(meeting(), NOW)).toBe(
      "Meets tomorrow at 6:30 PM",
    );
  });
});

describe("a message as an agenda item", () => {
  it("is its words on one line, cut at a word when long", () => {
    expect(agendaTextFromMessage("  New pop\nfilter  ")).toBe("New pop filter");
    const long = agendaTextFromMessage("word ".repeat(80));
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long.endsWith("…")).toBe(true);
    expect(agendaTextFromMessage(null)).toBe("");
  });

  it("can be added until the meeting ends, once, and never when deleted", () => {
    const event = meeting();
    expect(canAddMessageToAgenda(event, NOW, { id: "m1" }, "Mic stands")).toBe(
      true,
    );
    expect(canAddMessageToAgenda(null, NOW, { id: "m1" }, "Mic stands")).toBe(
      false,
    );
    expect(canAddMessageToAgenda(event, NOW, { id: "m1" }, "")).toBe(false);
    expect(
      canAddMessageToAgenda(
        event,
        NOW,
        { id: "m1", is_deleted: true },
        "Mic stands",
      ),
    ).toBe(false);
    expect(
      canAddMessageToAgenda(
        event,
        new Date(2026, 11, 11, 20),
        { id: "m1" },
        "Mic stands",
      ),
    ).toBe(false);
    const onIt = meeting({
      agenda: [
        item("a", { from_message: { channel_id: "c1", message_id: "m1" } }),
      ],
    });
    expect(agendaItemOfMessage(onIt, "m1")?.id).toBe("a");
    expect(canAddMessageToAgenda(onIt, NOW, { id: "m1" }, "Mic stands")).toBe(
      false,
    );
  });
});

describe("the offer under a message", () => {
  it("reads meeting business by its words alone", () => {
    expect(messageReadsAsMeetingBusiness("add it to the agenda")).toBe(true);
    expect(messageReadsAsMeetingBusiness("can we discuss dues")).toBe(true);
    expect(messageReadsAsMeetingBusiness("who has the aux")).toBe(false);
  });

  it("offers the agenda under your own recent message about the meeting", () => {
    expect(offer()).toEqual({
      state: "offer",
      label: "Add to tomorrow's agenda",
    });
  });

  it("offers nothing on anyone else's, an old one, a reply in a thread or small talk", () => {
    expect(offer(message({ sender_id: "u-other" }))).toBeNull();
    expect(
      offer(
        message({
          created_at: new Date(NOW.getTime() - 31 * 60_000).toISOString(),
        }),
      ),
    ).toBeNull();
    expect(offer(message({ thread_root_id: "m0" }))).toBeNull();
    expect(offer(message({ content: "who has the aux" }))).toBeNull();
    expect(offer(message({ is_deleted: true }))).toBeNull();
    expect(offer(message(), null)).toBeNull();
  });

  it("stops once closed, and once the meeting has started", () => {
    dismissedIds.add("m1");
    expect(offer()).toBeNull();
    dismissedIds.clear();
    dismissAgendaOffer("m1");
    expect(
      offer(message(), meeting(), new Date(2026, 11, 11, 18, 31)),
    ).toBeNull();
  });

  it("says the message is on the agenda, to everyone", () => {
    const onIt = meeting({
      agenda: [
        item("a", { from_message: { channel_id: "c1", message_id: "m1" } }),
      ],
    });
    expect(offer(message({ sender_id: "u-other" }), onIt)).toEqual({
      state: "added",
      label: "On tomorrow's agenda",
    });
  });
});
