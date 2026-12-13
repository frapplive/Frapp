import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  HANDED_OFF_PATHNAMES,
  activityHandoff,
  arrivedByLink,
  calendarDayHandoff,
  documentsHandoff,
  eventHandoff,
  eventsHandoff,
  markLinkArrival,
  markTargetArrival,
  postingHandoff,
  taskHandoff,
} from "./link-arrival";
import {
  MINUTES_DOCUMENTS_HREF,
  minutesDocumentsHref,
} from "@/lib/more/document-links";

/**
 * Old event and check-in links on the phone (#7412): only an arrival from
 * outside the app is marked, and only a switch that has answered on hands
 * it to the new Frapp's event page.
 */

const here = path.dirname(fileURLToPath(import.meta.url));

describe("the link mark", () => {
  it("names routes that exist", () => {
    // A pushed screen's route, or a tab's (Activity).
    const app = path.join(here, "..", "..", "app", "(app)");
    for (const pathname of HANDED_OFF_PATHNAMES) {
      expect(
        existsSync(path.join(app, `${pathname}.tsx`)) ||
          existsSync(path.join(app, "(tabs)", `${pathname}.tsx`)),
        pathname,
      ).toBe(true);
    }
  });

  it("marks today's minutes screens, which hand off to the meeting (3B12)", () => {
    expect(markLinkArrival("/minutes-details?id=m")).toBe(
      "/minutes-details?id=m&from=link",
    );
    expect(markLinkArrival("frapp://minutes-transcript?id=m")).toBe(
      "frapp://minutes-transcript?id=m&from=link",
    );
    // "Minutes posted" pushes today's minutes screen.
    expect(
      markTargetArrival({ pathname: "/minutes-details", params: { id: "m" } }),
    ).toEqual({
      pathname: "/minutes-details",
      params: { id: "m", from: "link" },
    });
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
      "/minutes-series?id=m",
      "frapp://chat?channelId=c",
      "https://app.frapp.live/join?t=abc",
      "/event-details?id=e&from=link",
      "not a url",
      "",
    ]) {
      expect(markLinkArrival(link)).toBe(link);
    }
  });

  it("marks the Calendar family's old routes (3A10)", () => {
    expect(markLinkArrival("frapp://task-details?id=t")).toBe(
      "frapp://task-details?id=t&from=link",
    );
    expect(markLinkArrival("/host-check-in?eventId=e")).toBe(
      "/host-check-in?eventId=e&from=link",
    );
    expect(markLinkArrival("/calendar-day?day=2026-12-03")).toBe(
      "/calendar-day?day=2026-12-03&from=link",
    );
    expect(markLinkArrival("/activity?review=t")).toBe(
      "/activity?review=t&from=link",
    );
    expect(markLinkArrival("frapp://tasks?task=t")).toBe(
      "frapp://tasks?task=t&from=link",
    );
    expect(markLinkArrival("/events")).toBe("/events?from=link");
  });

  it("marks a tapped push's task and Activity targets (#7461)", () => {
    expect(
      markTargetArrival({ pathname: "/task-details", params: { id: "t" } }),
    ).toEqual({ pathname: "/task-details", params: { id: "t", from: "link" } });
    expect(
      markTargetArrival({ pathname: "/activity", params: { review: "t" } }),
    ).toEqual({ pathname: "/activity", params: { review: "t", from: "link" } });
    expect(markTargetArrival({ pathname: "/activity" })).toEqual({
      pathname: "/activity",
      params: { from: "link" },
    });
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

  it("puts one mark in place of a from= already there", () => {
    expect(markLinkArrival("/event-details?id=e1&from=calendar")).toBe(
      "/event-details?id=e1&from=link",
    );
  });
});

describe("Resources' old routes (3C13)", () => {
  it("marks Documents, its Minutes view and the Minutes route", () => {
    expect(markLinkArrival("frapp://documents?type=minutes")).toBe(
      "frapp://documents?type=minutes&from=link",
    );
    expect(markLinkArrival("/documents")).toBe("/documents?from=link");
    expect(markLinkArrival("frapp://minutes")).toBe(
      "frapp://minutes?from=link",
    );
    // Another site's https `/documents` is nothing of ours.
    expect(markLinkArrival("https://example.com/documents")).toBe(
      "https://example.com/documents",
    );
  });

  it("carries the mark from the Minutes route on to Documents, and only a mark", () => {
    expect(minutesDocumentsHref(true)).toEqual({
      pathname: "/documents",
      params: { type: "minutes", from: "link" },
    });
    expect(minutesDocumentsHref(false)).toBe(MINUTES_DOCUMENTS_HREF);
  });

  it("opens the new Resources on its Minutes folder for the Minutes view, else its top", () => {
    expect(documentsHandoff("minutes")).toEqual({
      path: "/x/resources?type=minutes",
      subject: null,
    });
    expect(documentsHandoff(["minutes"]).path).toBe(
      "/x/resources?type=minutes",
    );
    expect(documentsHandoff(undefined).path).toBe("/x/resources");
    expect(documentsHandoff("pdf").path).toBe("/x/resources");
  });
});

describe("where an old route hands off (3A10)", () => {
  it("opens an event, a check-in or a host's code on the event's page", () => {
    expect(eventHandoff("e1")).toEqual({
      path: "/x/event?id=e1",
      subject: { event: "e1" },
    });
    expect(eventHandoff(["e1"], { excuse: true })?.path).toBe(
      "/x/event?id=e1&excuse=1",
    );
    expect(eventHandoff(undefined)).toBeNull();
    expect(eventHandoff("  ")).toBeNull();
  });

  it("opens a task on the task's screen", () => {
    expect(taskHandoff("t1")).toEqual({
      path: "/x/task?id=t1",
      subject: { task: "t1" },
    });
    expect(taskHandoff(undefined)).toBeNull();
  });

  it("opens Activity's task, review and request on the task's screen", () => {
    for (const key of ["task", "review", "extension"]) {
      expect(activityHandoff({ [key]: "t1" })).toEqual({
        path: "/x/task?id=t1",
        subject: { task: "t1" },
      });
    }
  });

  it("opens bare Activity on Calendar's Tasks view", () => {
    expect(activityHandoff({})).toEqual({
      path: "/x/calendar?view=tasks",
      subject: null,
    });
  });

  it("opens a posting on Calendar's Tasks, Whole chapter, held (#7713)", () => {
    expect(activityHandoff({ posting: "p 1" })).toEqual({
      path: "/x/calendar?view=tasks&posting=p%201",
      subject: null,
    });
    expect(postingHandoff(["p"])).toEqual({
      path: "/x/calendar?view=tasks&posting=p",
      subject: null,
    });
    expect(postingHandoff("  ")).toBeNull();
    expect(postingHandoff(undefined)).toBeNull();
  });

  it("opens a feed item on Calendar's Tasks, and New task on its form (#7713)", () => {
    expect(activityHandoff({ item: "i" })).toEqual({
      path: "/x/calendar?view=tasks",
      subject: null,
    });
    expect(activityHandoff({ new: "1" })).toEqual({
      path: "/x/task-new",
      subject: null,
    });
    // A posting named beside a task wins, as web's `/activity` rules take
    // it (#7713 review), so one old link lands alike on both apps.
    expect(activityHandoff({ task: "t1", posting: "p" }).path).toBe(
      "/x/calendar?view=tasks&posting=p",
    );
  });

  it("opens a day on Calendar's Month, and a bad day on Calendar", () => {
    expect(calendarDayHandoff("2026-12-03")).toEqual({
      path: "/x/calendar?day=2026-12-03",
      subject: null,
    });
    expect(calendarDayHandoff("soon").path).toBe("/x/calendar");
    expect(calendarDayHandoff(undefined).path).toBe("/x/calendar");
  });

  it("opens Events on Calendar, on Tasks when asked", () => {
    expect(eventsHandoff(undefined).path).toBe("/x/calendar");
    expect(eventsHandoff("tasks").path).toBe("/x/calendar?view=tasks");
  });
});
