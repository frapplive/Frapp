import { describe, expect, it } from "vitest";
import type { AskSource } from "@repo/validation";
import { askSourceOpening } from "./source-route";

function source(target: AskSource["target"]): AskSource {
  return {
    id: "s1",
    kind: "document",
    title: "Bylaws",
    detail: null,
    date: null,
    target,
  };
}

describe("askSourceOpening", () => {
  it("opens a document as a document, not a route", () => {
    expect(
      askSourceOpening(
        source({ type: "document", document_id: "d1", page: 3 }),
      ),
    ).toEqual({ kind: "document", documentId: "d1" });
  });

  it("downloads a backwork file rather than opening a screen (#5209)", () => {
    expect(
      askSourceOpening(source({ type: "backwork", backwork_id: "b1" })),
    ).toEqual({ kind: "backwork", backworkId: "b1" });
  });

  it("opens minutes on the minutes screen", () => {
    expect(
      askSourceOpening(source({ type: "meeting", meeting_id: "m1" })),
    ).toEqual({
      kind: "route",
      target: { pathname: "/minutes-details", params: { id: "m1" } },
    });
  });

  it("opens a channel message at the message, and a reply in its thread", () => {
    expect(
      askSourceOpening(
        source({ type: "message", channel_id: "c1", message_id: "x1" }),
      ),
    ).toEqual({
      kind: "route",
      target: {
        pathname: "/chat-thread",
        params: { channelId: "c1", focusMessageId: "x1" },
      },
    });
    expect(
      askSourceOpening(
        source({
          type: "message",
          channel_id: "c1",
          message_id: "x2",
          thread_root_id: "x1",
        }),
      ),
    ).toMatchObject({
      kind: "route",
      target: {
        pathname: "/chat-thread",
        params: { channelId: "c1", threadRootId: "x1", focusMessageId: "x2" },
      },
    });
  });

  it.each([
    ["members", "/directory"],
    ["events", "/events"],
    ["points", "/points"],
    ["tasks", "/activity"],
  ])("opens live %s data on its screen", (page, pathname) => {
    expect(askSourceOpening(source({ type: "page", page }))).toEqual({
      kind: "route",
      target: { pathname },
    });
  });

  it("opens the standings in the Directory, not the asker's own points (#5950)", () => {
    expect(
      askSourceOpening(source({ type: "page", page: "standings" })),
    ).toEqual({
      kind: "route",
      target: { pathname: "/directory", params: { sort: "points" } },
    });
  });

  // Dues coming back once the beta turns it on is `askSourceOpenTarget`'s
  // rule, tested in `@repo/validation`.
  it("has no link to Dues while Dues is off for the beta", () => {
    expect(askSourceOpening(source({ type: "page", page: "dues" }))).toBeNull();
  });

  it("has no link for what this build can't open", () => {
    expect(askSourceOpening(source(null))).toBeNull();
    // A target a newer server added.
    expect(
      askSourceOpening(source({ type: "poll", poll_id: "p1" })),
    ).toBeNull();
    // A known target missing its id.
    expect(askSourceOpening(source({ type: "meeting" }))).toBeNull();
    expect(
      askSourceOpening(source({ type: "page", page: "vault" })),
    ).toBeNull();
  });
});
