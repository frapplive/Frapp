import { describe, expect, it } from "vitest";
import type { AskSource } from "@repo/validation";
import { askSourceAt, askSourceHref } from "./source-href";

const source = (target: Record<string, unknown> | null): AskSource => ({
  id: "s1",
  kind: "document",
  title: "Bylaws",
  detail: null,
  date: null,
  target: target as AskSource["target"],
});

/** Where each kind of source opens in the new app (3E4). */
describe("askSourceHref", () => {
  it("opens a document, minutes and a message at the app's own link shapes", () => {
    expect(
      askSourceHref(source({ type: "document", document_id: "d 1" })),
    ).toBe("/documents?document=d%201");
    expect(askSourceHref(source({ type: "meeting", meeting_id: "m1" }))).toBe(
      "/meetings/m1",
    );
    expect(
      askSourceHref(
        source({ type: "message", channel_id: "c1", message_id: "x1" }),
      ),
    ).toBe("/chat?channel=c1&message=x1");
    // A reply opens in its thread, because the channel never lists it.
    expect(
      askSourceHref(
        source({
          type: "message",
          channel_id: "c1",
          message_id: "x2",
          thread_root_id: "x1",
        }),
      ),
    ).toBe("/chat?channel=c1&thread=x1&message=x2");
  });

  it("opens live data on its page, points on your own panel and the standings ranked", () => {
    const page = (name: string) =>
      askSourceHref(source({ type: "page", page: name }));
    expect(page("members")).toBe("/members");
    expect(page("events")).toBe("/events");
    // Calendar's Tasks, and not its days.
    expect(page("tasks")).toBe("/events?view=tasks");
    expect(page("points")).toBe("/profile?open=points");
    expect(page("standings")).toBe("/members?sort=points");
  });

  it("opens a class file in Frapp's own viewer", () => {
    expect(askSourceHref(source({ type: "backwork", backwork_id: "b1" }))).toBe(
      "/documents?view=backwork&document=b1",
    );
  });

  it("reads a message in the middle, and leaves the rest to the address", () => {
    expect(
      askSourceAt(
        source({ type: "message", channel_id: "c1", message_id: "x1" }),
      ),
    ).toBe("middle");
    expect(
      askSourceAt(source({ type: "document", document_id: "d1" })),
    ).toBeUndefined();
  });

  it("opens nothing for Dues or a target it doesn't know", () => {
    expect(askSourceHref(source({ type: "page", page: "dues" }))).toBeNull();
    expect(askSourceHref(source({ type: "poll" }))).toBeNull();
    expect(askSourceHref(source(null))).toBeNull();
  });
});
