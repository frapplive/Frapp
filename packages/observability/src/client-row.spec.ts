import { describe, expect, it } from "vitest";
import { clientRow, updateOf, visitOf } from "./client-row";
import { asWord, cleanFacts, type ClientRow, isWord } from "./row";

const UUID = "0c000000-0000-4000-8000-000000000001";
const ROW: ClientRow = {
  id: UUID,
  at: "2026-12-24T00:00:00.000Z",
  kind: "act",
  name: "PATCH /v1/tasks/{id}",
  outcome: "refused",
  code: "task.closed",
  ms: 12,
  visit: "v0123456789abcdef",
  seq: 3,
  target: 1,
  screen: "tasks/[id]",
  version: "1.2.0",
  update_id: "0a1b2c3d",
  request_id: `req_${UUID}`,
  chapter: "c1",
  facts: { away: true },
  quiet: undefined,
};

describe("a row an app sent", () => {
  it("is kept as it is when it has the shapes ours have", () => {
    expect(clientRow(ROW)).toEqual(ROW);
    expect(clientRow({ ...ROW, ms: 12.4, quiet: true })).toEqual({
      ...ROW,
      quiet: true,
    });
    for (const more of [
      { kind: "screen", name: "tasks/[id]" },
      { kind: "shown", name: "sheet-opened" },
      { kind: "fact", name: "contact-email" },
      { kind: "check", name: "mine-on-screen", code: "not-drawn" },
    ]) {
      expect(clientRow({ ...ROW, ...more })).toMatchObject(more);
    }
    // The web's build is a commit's first seven characters.
    expect(clientRow({ ...ROW, version: "0a1b2c3" })?.version).toBe("0a1b2c3");
  });

  it.each([
    ["nothing", null],
    ["a word", "row"],
    ["a list", [ROW]],
    ["a kind only the API writes", { ...ROW, kind: "request" }],
    ["a call that isn't one", { ...ROW, name: "PATCH my name is Bob" }],
    ["a call with a record's id", { ...ROW, name: `GET /v1/tasks/${UUID}` }],
    // Spelled another way, a quiet feature's would pass for another's.
    ["a call in capitals", { ...ROW, name: "POST /V1/chat/reports" }],
    ["a call with a slash too many", { ...ROW, name: "GET /v1//rush" }],
    ["shown by nothing of ours", { ...ROW, kind: "shown", name: "a-word" }],
    [
      "a check that isn't one of ours",
      { ...ROW, kind: "check", name: "a-word" },
    ],
    ["a screen by its address", { ...ROW, kind: "screen", name: `t/${UUID}` }],
    ["a sentence for a name", { ...ROW, kind: "shown", name: "call Bob" }],
    ["no time", { ...ROW, at: "yesterday" }],
    ["a number for a time", { ...ROW, at: 1 }],
    ["no id", { ...ROW, id: undefined }],
    ["an id anyone could guess", { ...ROW, id: "1" }],
  ])("is dropped when it is %s", (_what, raw) => {
    expect(clientRow(raw)).toBeNull();
  });

  it("loses only what isn't ours to keep", () => {
    const row = clientRow({
      ...ROW,
      person: "someone else",
      received_at: "long ago",
      app: "admin",
      platform: "toaster",
      outcome: "great",
      code: "please call Bob",
      ms: "soon",
      visit: UUID,
      seq: -1,
      target: Infinity,
      screen: `tasks/${UUID}`,
      version: "v1; drop",
      update_id: "nope",
      request_id: "Bob's request",
      chapter: 5,
      facts: { note: "call me at five", tries: 2 },
      quiet: "yes",
    });
    expect(JSON.parse(JSON.stringify(row))).toEqual({
      id: ROW.id,
      at: ROW.at,
      kind: ROW.kind,
      name: ROW.name,
      facts: { tries: 2 },
    });
  });

  it("has a visit and an update of the shapes our headers send", () => {
    expect(visitOf(ROW.visit)).toBe(ROW.visit);
    expect(visitOf([ROW.visit])).toBeUndefined();
    expect(visitOf(`v${UUID}`)).toBeUndefined();
    expect(updateOf("0a1b2c3d")).toBe("0a1b2c3d");
    expect(updateOf("0A1B2C3D-0000")).toBeUndefined();
  });
});

describe("wording as one word", () => {
  it.each([
    ["Report message", "Report-message"],
    ["event-excuses: title", "event-excuses:title"],
    ["Couldn't save that.", "Couldnt-save-that"],
    ["Couldn’t save. Bob closed this task.", "Couldnt-save"],
    ["3 photos", "photos"],
    ["…", ""],
    ["w".repeat(60), "w".repeat(40)],
  ])("writes %j as %j", (text, word) => {
    expect(asWord(text)).toBe(word);
    if (word) expect(isWord(word)).toBe(true);
  });

  it("leaves nothing of a fact that no row may hold", () => {
    expect(
      cleanFacts({ [UUID]: 1, id: UUID, typed: "a b", n: NaN, ok: true }),
    ).toEqual({ ok: true });
  });
});
