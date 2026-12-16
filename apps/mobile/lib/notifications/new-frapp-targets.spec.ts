import { describe, expect, it, vi } from "vitest";
import {
  minutesIdOf,
  newFrappTargetOf,
  openNewFrappTarget,
} from "./new-frapp-targets";
import { resolveNotificationTarget } from "./targets";

/** What a push with this target and these extras resolves to today. */
const resolved = (
  target: Record<string, string>,
  extra: Record<string, string> = {},
) => resolveNotificationTarget({ target, ...extra });

/**
 * Every push the API sends, as an account on the new look opens it (#8023):
 * the new screen, or `null` where today's route hands off itself.
 */
describe("newFrappTargetOf", () => {
  it.each([
    [{ screen: "chat", channelId: "c1" }, "/x/channel?channel=c1"],
    [{ screen: "points" }, "/x/profile?open=points"],
    [{ screen: "service" }, "/x/profile?open=service"],
    [{ screen: "billing" }, "/x/profile"],
    [{ screen: "members" }, "/x/directory"],
    [{ screen: "rush", candidateId: "p1" }, "/x/prospect?prospect=p1"],
    [{ screen: "ai_suggestions" }, "/x/calendar?view=tasks"],
  ])("opens %o at %s", (target, path) => {
    expect(newFrappTargetOf(resolved(target))).toEqual({ path });
  });

  it("opens the suggestions push on the minutes it names, once read (#7811)", () => {
    const fromMinutes = resolved({
      screen: "ai_suggestions",
      sourceType: "meeting",
      sourceId: "m1",
    });
    expect(minutesIdOf(fromMinutes)).toBe("m1");
    expect(
      newFrappTargetOf(fromMinutes, { event_id: "e1", status: "posted" }),
    ).toEqual({ path: "/x/event?id=e1" });
    expect(
      newFrappTargetOf(fromMinutes, { event_id: null, status: "posted" }),
    ).toEqual({ path: "/x/meeting?id=m1" });
    // Minutes that didn't read: Calendar's Tasks, where Suggested lists them.
    expect(newFrappTargetOf(fromMinutes)).toEqual({
      path: "/x/calendar?view=tasks",
    });
  });

  it("opens a chat push at the message it quotes", () => {
    expect(
      newFrappTargetOf(
        resolved({ screen: "chat", channelId: "c1" }, { messageId: "m9" }),
      ),
    ).toEqual({ path: "/x/channel?channel=c1&message=m9" });
  });

  it("opens a thread reply over its channel", () => {
    expect(
      newFrappTargetOf(
        resolved({ screen: "chat", channelId: "c1", threadRootId: "r1" }),
      ),
    ).toEqual({
      path: "/x/thread?channel=c1&thread=r1",
      under: "/x/channel?channel=c1",
    });
  });

  it.each([
    [{ screen: "events", eventId: "e1" }, "/x/event?id=e1"],
    [{ screen: "tasks", taskId: "t1" }, "/x/task?id=t1"],
    [{ screen: "tasks", taskId: "t1", view: "review" }, "/x/task?id=t1"],
    [{ screen: "tasks", taskId: "t1", view: "extension" }, "/x/task?id=t1"],
    [{ screen: "tasks" }, "/x/calendar?view=tasks"],
    [{ screen: "activity" }, "/x/calendar?view=tasks"],
  ])("opens %o straight at %s (#8046)", (target, path) => {
    expect(newFrappTargetOf(resolved(target))).toEqual({ path });
  });

  it("opens a new report's push on Settings' report queue", () => {
    const opened = newFrappTargetOf(resolved({ screen: "chat_reports" }));
    expect(opened?.path.startsWith("/x/settings")).toBe(true);
  });

  it("opens minutes where they stand, once read", () => {
    const minutes = resolved({
      screen: "events",
      eventId: "e1",
      meetingId: "m1",
    });
    expect(newFrappTargetOf(minutes)).toBeNull();
    expect(
      newFrappTargetOf(minutes, { event_id: "e1", status: "draft" }),
    ).toEqual({ path: "/x/minutes?id=m1" });
    expect(
      newFrappTargetOf(minutes, { event_id: "e1", status: "posted" }),
    ).toEqual({ path: "/x/event?id=e1" });
    // Minutes with no event open on their own screen (#7809).
    expect(
      newFrappTargetOf(minutes, { event_id: null, status: "posted" }),
    ).toEqual({ path: "/x/meeting?id=m1" });
  });

  it("leaves the recorder's own minutes screen to today's", () => {
    expect(
      newFrappTargetOf(
        { pathname: "/minutes-details", params: { id: "m1", record: "1" } },
        { event_id: "e1", status: "draft" },
      ),
    ).toBeNull();
  });

  it.each([[{ screen: "something_new" }], [{ screen: "discord_import" }]])(
    "leaves %o on the notification list it falls back to",
    (target) => {
      expect(newFrappTargetOf(resolved(target))).toBeNull();
    },
  );
});

describe("openNewFrappTarget", () => {
  const router = () => ({
    push: vi.fn(),
    replace: vi.fn(),
    dismissTo: vi.fn(),
  });

  it("pushes over today's app, a tab included", () => {
    const r = router();
    openNewFrappTarget(r, { path: "/x/profile?open=points" }, "/");
    expect(r.push).toHaveBeenCalledWith("/x/profile?open=points");
  });

  it("replaces the same screen from inside the new Frapp", () => {
    const r = router();
    openNewFrappTarget(r, { path: "/x/channel?channel=c2" }, "/x/channel");
    expect(r.replace).toHaveBeenCalledWith("/x/channel?channel=c2");
  });

  it("pushes a record's screen over the same screen, so Back returns to it", () => {
    const r = router();
    openNewFrappTarget(r, { path: "/x/task?id=t2" }, "/x/task");
    expect(r.push).toHaveBeenCalledWith("/x/task?id=t2");
    expect(r.replace).not.toHaveBeenCalled();
  });
});
