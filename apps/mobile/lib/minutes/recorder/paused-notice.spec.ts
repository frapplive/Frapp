import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => ({ present: vi.fn(), clear: vi.fn() }));
vi.mock("@/lib/notifications/push", () => ({
  presentLocalNotification: push.present,
  clearLocalNotification: push.clear,
}));

import {
  clearRecordingPausedNotice,
  notifyRecordingPaused,
  resetRecordingPausedNoticeForTests,
} from "./paused-notice";

/** "Recording paused" while Frapp is not on screen (#8045). */
describe("the recording's paused notice", () => {
  const subject = {
    meetingId: "meeting-1",
    eventId: "event-1",
    eventName: "Chapter meeting",
    maxSeconds: 7200,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetRecordingPausedNoticeForTests();
    push.present.mockResolvedValue("local-1");
    push.clear.mockResolvedValue(undefined);
  });

  it("names the meeting and opens its event's page", async () => {
    await notifyRecordingPaused(subject);
    expect(push.present).toHaveBeenCalledWith({
      title: "Recording paused",
      body: "Open Frapp to keep recording Chapter meeting.",
      data: { target: { screen: "events", eventId: "event-1" } },
    });
  });

  it("opens minutes with no event on their own page", async () => {
    await notifyRecordingPaused({ ...subject, eventId: null });
    expect(push.present.mock.calls[0]![0].data).toEqual({
      target: { screen: "events", meetingId: "meeting-1" },
    });
  });

  it("keeps one at a time, and goes when the recording is back", async () => {
    await notifyRecordingPaused(subject);
    push.present.mockResolvedValue("local-2");
    await notifyRecordingPaused(subject);
    expect(push.clear).toHaveBeenCalledWith("local-1");
    await clearRecordingPausedNotice();
    expect(push.clear).toHaveBeenLastCalledWith("local-2");
  });

  it("a clear while the post is in flight wins", async () => {
    let land!: (id: string) => void;
    push.present.mockReturnValue(new Promise<string>((resolve) => (land = resolve)));
    const posting = notifyRecordingPaused(subject);
    await Promise.resolve();
    await clearRecordingPausedNotice();
    land("local-9");
    await posting;
    expect(push.clear).toHaveBeenCalledWith("local-9");
  });

  it("never throws when the phone can't post", async () => {
    push.present.mockRejectedValue(new Error("no module"));
    await expect(notifyRecordingPaused(subject)).resolves.toBeUndefined();
  });
});
