import { describe, expect, it } from "vitest";
import {
  isQuietName,
  isQuietRequest,
  isQuietRow,
  NOTIFICATION_OPENED,
} from "./quiet-features";

describe("a quiet feature's names", () => {
  it.each([
    "bid-vote",
    "rush/prospect",
    "council-recruitment",
    "settings/chapter/recruitment",
    "events/event/excuse",
    "council-candidate",
    "f/[id]",
    "withdraw",
    "school/[token]",
    "council-form:1",
    "Add a school address",
    "Report message",
    "Block-this-person",
    "Unblock",
    "event-excuses:title",
    "Who voted",
    "Who-voted",
    "failed:title",
    "settings-page/recruitment",
    "settings-page/chat/view",
    "settings-page/chapter-chat/tab/view",
    "settings-page/chapter-chat/view",
    "team/reports",
    "channel-reports",
    "Decline request",
    "Decline-request:failed",
    "Couldn't decline the request",
  ])("knows %s", (name) => expect(isQuietName(name)).toBe(true));

  it.each([
    "events/event",
    "council-event",
    "settings/chapter/reports",
    "settings-page/reports",
    "settings-page/chat",
    "settings-page/chapter-chat/tab",
    "settings-page/roles/item/view",
    "reports-page:line",
    "forbidden",
    "form",
    "Copy link",
    "Pick your school",
    "Accept request: failed",
    "message-request",
  ])("leaves %s alone", (name) => {
    expect(isQuietName(name)).toBe(false);
  });
});

describe("a quiet feature's rows", () => {
  const row = { kind: "shown", name: "toast-shown" } as const;
  const opened = { kind: "fact", name: NOTIFICATION_OPENED } as const;

  it.each([
    [{ ...row, screen: "rush" }],
    [{ ...row, facts: { sheet: "Report-message" } }],
    [{ kind: "screen", name: "bid-vote" }],
    [{ kind: "act", name: "POST /v1/events/{eventId}/excuses" }],
    [{ kind: "act", name: "PATCH /v1/notifications/{id}/read" }],
    [
      {
        kind: "act",
        name: "POST /v1/shared-conversations/requests/{id}/decline",
      },
    ],
    [{ kind: "fact", name: "shared-request-declined" }],
    // Whatever is done on one of its screens.
    [{ kind: "act", name: "GET /v1/members", screen: "rush" }],
    [{ kind: "fact", name: "message-reported" }],
    [{ kind: "fact", name: "attendance-marked", facts: { status: "EXCUSED" } }],
    [
      {
        kind: "check",
        name: "real-names",
        screen: "settings/chapter/moderation",
      },
    ],
    [{ ...opened, facts: { category: "rush" } }],
    [{ ...opened, facts: { category: "moderation" } }],
    [{ ...opened, facts: { category: "admin" }, screen: "bid-vote" }],
  ] as const)("knows %j", (quiet) => expect(isQuietRow(quiet)).toBe(true));

  it.each([
    [{ ...row, screen: "events/event", facts: { toast: "Saved", ok: true } }],
    [{ kind: "act", name: "POST /v1/events", screen: "events" }],
    [{ kind: "fact", name: "contact-email", facts: { action: "send" } }],
    [{ kind: "request", name: "POST /v1/chat/reports" }],
    [{ kind: "check", name: "real-names", screen: "channel" }],
    [{ ...opened, facts: { category: "events" }, screen: "event" }],
  ] as const)("leaves %j alone", (named) =>
    expect(isQuietRow(named)).toBe(false),
  );

  it("reads a route as the API's router writes it and as its contract does", () => {
    expect(isQuietRequest("/v1/suggestions/:id/block")).toBe(true);
    expect(isQuietRequest("/v1/suggestions/{id}/block")).toBe(true);
    expect(isQuietRequest("/v1/suggestions/{id}")).toBe(false);
  });
});
