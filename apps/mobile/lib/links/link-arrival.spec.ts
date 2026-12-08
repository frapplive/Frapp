import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  HANDED_OFF_PATHNAMES,
  arrivedByLink,
  linkHandoffState,
  markLinkArrival,
  markTargetArrival,
} from "./link-arrival";

/**
 * Old event and check-in links on the phone (#7412): only an arrival from
 * outside the app is marked, and only a switch that has answered on hands
 * it to the new Frapp's event page.
 */

const here = path.dirname(fileURLToPath(import.meta.url));

describe("the link mark", () => {
  it("names routes that exist", () => {
    for (const pathname of HANDED_OFF_PATHNAMES) {
      expect(
        existsSync(
          path.join(here, "..", "..", "app", "(app)", `${pathname}.tsx`),
        ),
        pathname,
      ).toBe(true);
    }
  });

  it("marks a check-in or event route in every form a link takes", () => {
    expect(markLinkArrival("https://app.frapp.live/check-in?event=e&t=x")).toBe(
      "https://app.frapp.live/check-in?event=e&t=x&from=link",
    );
    expect(markLinkArrival("frapp://check-in?event=e&t=x")).toBe(
      "frapp://check-in?event=e&t=x&from=link",
    );
    expect(markLinkArrival("exp://10.0.0.2:8081/--/event-details?id=e")).toBe(
      "exp://10.0.0.2:8081/--/event-details?id=e&from=link",
    );
    expect(markLinkArrival("/event-details")).toBe("/event-details?from=link");
    expect(markLinkArrival("/event-details?id=e#top")).toBe(
      "/event-details?id=e&from=link#top",
    );
  });

  it("leaves every other route, and a path already marked, as it came", () => {
    for (const link of [
      "/host-check-in?eventId=e",
      "frapp://chat?channelId=c",
      "https://app.frapp.live/join?t=abc",
      "/event-details?id=e&from=link",
      "not a url",
      "",
    ]) {
      expect(markLinkArrival(link)).toBe(link);
    }
  });

  it("marks a tapped push's event target, and no other", () => {
    expect(
      markTargetArrival({ pathname: "/event-details", params: { id: "e" } }),
    ).toEqual({
      pathname: "/event-details",
      params: { id: "e", from: "link" },
    });
    const channel = { pathname: "/chat-thread", params: { channelId: "c" } };
    expect(markTargetArrival(channel)).toBe(channel);
  });

  it("reads the mark off a route's params", () => {
    expect(arrivedByLink("link")).toBe(true);
    expect(arrivedByLink(["link"])).toBe(true);
    expect(arrivedByLink(undefined)).toBe(false);
    expect(arrivedByLink("calendar")).toBe(false);
  });
});

describe("what a legacy screen does with an arrival", () => {
  it("keeps today's screen for today's own pushes, whatever the switch says", () => {
    expect(
      linkHandoffState(false, { isPending: false, data: { on: true } }),
    ).toBe("show");
  });

  it("holds while the switch is unread, as on a cold start", () => {
    expect(linkHandoffState(true, { isPending: true })).toBe("hold");
  });

  it("hands off once the switch answers on", () => {
    expect(
      linkHandoffState(true, { isPending: false, data: { on: true } }),
    ).toBe("handoff");
  });

  it("falls back to today's screen when the switch is off or its read failed", () => {
    expect(
      linkHandoffState(true, { isPending: false, data: { on: false } }),
    ).toBe("show");
    expect(linkHandoffState(true, { isPending: false })).toBe("show");
  });
});
