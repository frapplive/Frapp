import { describe, expect, it, vi } from "vitest";
import { newFrappTargetOf, openNewFrappTarget } from "./new-frapp-targets";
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
    [{ screen: "events", eventId: "e1" }],
    [{ screen: "events", eventId: "e1", meetingId: "m1" }],
    [{ screen: "tasks", taskId: "t1" }],
    [{ screen: "tasks", taskId: "t1", view: "review" }],
    [{ screen: "tasks" }],
    [{ screen: "activity" }],
    [{ screen: "chat_reports" }],
    [{ screen: "something_new" }],
  ])("leaves %o to today's route, which hands off itself", (target) => {
    expect(newFrappTargetOf(resolved(target))).toBeNull();
  });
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
});
