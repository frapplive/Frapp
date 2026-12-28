import { describe, expect, it } from "vitest";
import type { ComposerMentions } from "./composer-mentions";
import { mentionListSaid, type MentionRow } from "./mention-rows";

const NOW = new Date(2026, 11, 28, 12);
const ON = { tasks: true, events: true, documents: false };
const TINT = { fill: "#222", text: "#eee" };
const MENTIONS = {
  titleOf: (id: string) => (id === "u1" ? "Recruitment Chair" : null),
  avatarFor: () => null,
  avatarTintFor: () => TINT,
} as unknown as ComposerMentions;

const said = (...rows: unknown[]) =>
  mentionListSaid(rows as MentionRow[], MENTIONS, ON, NOW);
const person = (user_id: string, display_name: string) => ({
  kind: "member",
  label: display_name,
  member: { user_id, display_name },
});
const role = (name: string, more: object = {}) => ({
  kind: "role",
  label: name,
  role: { role_id: name, name, mentionable: true, ...more },
});
const task = (more: object = {}) => ({
  kind: "task",
  task: { id: "t1", title: "Book the van", done: false, ...more },
});

describe("the @ list", () => {
  it("names people and roles apart, with a line where the roles begin", () => {
    const { rows } = said(
      person("u1", "Maya Kim"),
      person("u2", "Cole Hartman"),
      role("Officers", { member_count: 4, color: "#3366FF" }),
      role("everyone", { member_count: 40 }),
    );
    expect(rows.map(({ ruled }) => ruled)).toEqual([false, false, true, false]);
    expect(rows[0]).toMatchObject({
      key: "member-u1",
      label: "Maya Kim",
      after: "Recruitment Chair",
      lead: { face: { src: null, tint: TINT } },
    });
    expect(rows[1]!.after).toBeUndefined();
    expect(rows[2]).toMatchObject({ after: "4 people", key: "role-Officers" });
    expect(rows[2]!.lead).toMatchObject({ symbol: "people" });
    // Who, not how many.
    expect(rows[3]!.after).not.toMatch(/\d/);
  });

  it("draws no line over roles with nobody before them", () => {
    expect(said(role("Officers")).rows[0]!.ruled).toBe(false);
  });

  it("marks Frapp's own row, which has no picture before it", () => {
    const [row] = said({ kind: "ask", label: "Frapp" }).rows;
    expect(row).toMatchObject({ key: "ask", asks: true, label: "Frapp" });
    expect(row!.lead).toBeUndefined();
  });
});

describe("the + list", () => {
  it("is named for the kinds the chapter has on", () => {
    expect(said(task()).label).not.toBe(said(person("u1", "Maya Kim")).label);
    expect(said(task()).label).not.toMatch(/document/i);
  });

  it("tells a task that is done and one past its day apart", () => {
    const [open] = said(task({ due_date: "2026-12-30" })).rows;
    expect(open).toMatchObject({ quiet: false, late: false });
    expect(said(task({ done: true })).rows[0]!.quiet).toBe(true);
    expect(said(task({ due_date: "2026-12-04" })).rows[0]!.late).toBe(true);
  });

  it("wears each kind's symbol, and says who and when under the name", () => {
    const { rows } = said(
      task({ due_date: "2026-12-30" }),
      {
        kind: "event",
        event: { id: "e1", name: "Formal", start_time: "2026-12-30T20:00:00Z" },
      },
      { kind: "document", document: { id: "d1", title: "Bylaws" } },
    );
    expect(rows.map(({ lead }) => lead)).toEqual([
      { symbol: "task" },
      { symbol: "event" },
      { symbol: "document" },
    ]);
    expect(rows[0]!.detail).toBe("Due Wednesday");
    expect(rows[1]!.detail).toBe("Wednesday, December 30");
    expect(rows.map(({ after }) => after)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });
});
