import { describe, expect, it } from "vitest";
import { systemLinkPath } from "./new-frapp-link";

const ORIGIN = "https://app.frapp.live";
const ORIGINS = [ORIGIN];

/**
 * A link the system opens the app with, on a phone on the new look (#8046):
 * the new Frapp's screen, straight, as a tapped push opens it. Made-up ids.
 */
describe("a link from outside the app on the new look", () => {
  it.each([
    [`${ORIGIN}/chat?channel=c1`, "/x/channel?channel=c1"],
    [
      `${ORIGIN}/chat?channel=c1&message=m9`,
      "/x/channel?channel=c1&message=m9",
    ],
    [`${ORIGIN}/chat?channel=c1&thread=r1`, "/x/thread?channel=c1&thread=r1"],
    [`${ORIGIN}/events?event=e1`, "/x/event?id=e1"],
    [`${ORIGIN}/members?member=u1`, "/x/member?member=u1"],
    [`${ORIGIN}/rush?prospect=p1`, "/x/prospect?prospect=p1"],
    [`${ORIGIN}/photos?album=a1`, "/x/photo-album?id=a1"],
  ])("opens %s at %s", (link, path) => {
    expect(systemLinkPath(link, true, ORIGINS)).toBe(path);
  });

  it.each([
    ["frapp://chat?channel=c1&message=m9", "/x/channel?channel=c1&message=m9"],
    ["frapp-staging://event-details?id=e1", "/x/event?id=e1"],
    ["frapp://task-details?id=t1", "/x/task?id=t1"],
    ["frapp://tasks?task=t1", "/x/task?id=t1"],
    ["frapp://tasks", "/x/calendar?view=tasks"],
    ["frapp://member?userId=u1", "/x/member?member=u1"],
    ["/rush-prospect?candidateId=p1", "/x/prospect?prospect=p1"],
    ["exp://192.168.1.2:8081/--/photo-album?id=a1", "/x/photo-album?id=a1"],
    ["frapp://points", "/x/profile?open=points"],
  ])("opens the app's own link %s at %s", (link, path) => {
    expect(systemLinkPath(link, true, ORIGINS)).toBe(path);
  });

  it("keeps today's route, marked, for what the new Frapp opens by its own rules", () => {
    // A check-in code keeps its own hand-off; minutes are read first.
    expect(systemLinkPath("/check-in?event=e1&t=x", true, ORIGINS)).toBe(
      "/check-in?event=e1&t=x&from=link",
    );
    expect(systemLinkPath("frapp://minutes-details?id=m1", true, ORIGINS)).toBe(
      "frapp://minutes-details?id=m1&from=link",
    );
  });

  it("passes through what isn't a Frapp screen", () => {
    for (const link of [
      "com.googleusercontent.apps.123:/oauthredirect?code=abc",
      "https://example.com/chat?channel=c1",
      "frapp://chat?channelId=c1",
      "/x/channel?channel=c1",
      "not a url",
    ]) {
      expect(systemLinkPath(link, true, ORIGINS), link).toBe(link);
    }
  });

  it("opens today's screens on the previous look", () => {
    expect(systemLinkPath(`${ORIGIN}/chat?channel=c1`, false, ORIGINS)).toBe(
      "/chat-thread?channelId=c1",
    );
  });
});
