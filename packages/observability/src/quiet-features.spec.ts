import { describe, expect, it } from "vitest";
import { isQuietName, isQuietRequest, isQuietRow } from "./quiet-features";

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
  ])("knows %s", (name) => expect(isQuietName(name)).toBe(true));

  it.each([
    "events/event",
    "council-event",
    "settings/chapter/reports",
    "reports-page:line",
    "forbidden",
    "form",
    "Copy link",
    "Pick your school",
  ])("leaves %s alone", (name) => {
    expect(isQuietName(name)).toBe(false);
  });
});

describe("a quiet feature's rows", () => {
  const row = { kind: "shown", name: "toast-shown" } as const;

  it.each([
    [{ ...row, screen: "rush" }],
    [{ ...row, facts: { sheet: "Report-message" } }],
    [{ kind: "screen", name: "bid-vote" }],
    [{ kind: "act", name: "POST /v1/events/{eventId}/excuses" }],
    // Whatever is done on one of its screens.
    [{ kind: "act", name: "GET /v1/members", screen: "rush" }],
    [{ kind: "fact", name: "message-reported" }],
    [{ kind: "fact", name: "attendance-marked", facts: { status: "EXCUSED" } }],
  ] as const)("knows %j", (quiet) => expect(isQuietRow(quiet)).toBe(true));

  it.each([
    [{ ...row, screen: "events/event", facts: { toast: "Saved", ok: true } }],
    [{ kind: "act", name: "POST /v1/events", screen: "events" }],
    [{ kind: "fact", name: "contact-email", facts: { action: "send" } }],
    [{ kind: "request", name: "POST /v1/chat/reports" }],
  ] as const)("leaves %j alone", (named) =>
    expect(isQuietRow(named)).toBe(false),
  );

  it("reads a route as the API's router writes it and as its contract does", () => {
    expect(isQuietRequest("/v1/suggestions/:id/block")).toBe(true);
    expect(isQuietRequest("/v1/suggestions/{id}/block")).toBe(true);
    expect(isQuietRequest("/v1/suggestions/{id}")).toBe(false);
  });
});
