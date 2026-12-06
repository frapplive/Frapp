import { describe, expect, it } from "vitest";
import {
  addAgendaItem,
  agendaItemsChanged,
  agendaOutlineRows,
  canIndentAgendaItem,
  canOutdentAgendaItem,
  indentAgendaItem,
  moveAgendaItem,
  normalizeAgendaOutline,
  outdentAgendaItem,
  agendaProgressLabel,
  removeAgendaItem,
  stepAgendaItem,
  toggleAgendaTabled,
  type EventAgendaItem,
  agendaWithPending,
  agendaProblem,
  EVENT_AGENDA_ITEM_MAX,
  agendaCheckOffOpen,
  reorderEventEntry,
  readEventAgenda,
  toggleAgendaItem,
  hiddenEventAttachmentCount,
  withKeptAgendaFields,
  withKeptEventAttachments,
} from "./event-agenda";

describe("event agenda helpers (#4934)", () => {
  it("reads a malformed agenda as empty and skips bad entries", () => {
    expect(readEventAgenda(undefined)).toEqual([]);
    expect(readEventAgenda("x")).toEqual([]);
    expect(
      readEventAgenda([
        { id: "a", text: "One", done: true },
        { id: "b", text: "Two" },
        { text: "no id" },
        null,
      ]),
    ).toEqual([
      { id: "a", text: "One", done: true },
      { id: "b", text: "Two", done: false },
    ]);
  });

  it("puts a line still in the add field on the end, when it would be taken", () => {
    const items = [{ id: "a", text: "A", done: false }];
    const id = () => "new";
    expect(agendaWithPending(items, "  Budget  review ", id)).toEqual([
      ...items,
      { id: "new", text: "Budget review", done: false },
    ]);
    expect(agendaWithPending(items, "   ", id)).toEqual(items);
    expect(agendaWithPending(items, "x".repeat(201), id)).toEqual(items);
  });

  it("toggles one item", () => {
    const items = [
      { id: "a", text: "A", done: false },
      { id: "b", text: "B", done: false },
    ];
    expect(toggleAgendaItem(items, "b")[1].done).toBe(true);
  });

  it("sets a check to the value given, so a replay never undoes it (#6483)", () => {
    const items = [{ id: "a", text: "A", done: true }];
    expect(toggleAgendaItem(items, "a", true)[0].done).toBe(true);
    expect(toggleAgendaItem(items, "a", false)[0].done).toBe(false);
  });

  it("says why an agenda can't be saved", () => {
    expect(agendaProblem([{ text: "ok" }])).toBeNull();
    expect(agendaProblem([{ text: " " }])).toMatch(/needs some text/);
    expect(
      agendaProblem([{ text: "x".repeat(EVENT_AGENDA_ITEM_MAX + 1) }]),
    ).toMatch(/under/);
  });
});

describe("agendaCheckOffOpen (Paul 2026-11-19)", () => {
  const start = "2026-11-19T20:00:00.000Z";
  it("waits for the meeting to start", () => {
    expect(agendaCheckOffOpen(start, new Date("2026-11-19T19:59:00Z"))).toBe(
      false,
    );
  });
  it("opens at the start and stays open after the end", () => {
    expect(agendaCheckOffOpen(start, new Date(start))).toBe(true);
    expect(agendaCheckOffOpen(start, new Date("2026-11-20T09:00:00Z"))).toBe(
      true,
    );
  });
  it("never locks on a start it can't read", () => {
    expect(agendaCheckOffOpen(null, new Date())).toBe(true);
    expect(agendaCheckOffOpen("soon", new Date())).toBe(true);
  });
});

describe("reorderEventEntry", () => {
  const ids = (items: { id: string }[]) => items.map((item) => item.id);
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
  it("moves an entry to where it is dropped", () => {
    expect(ids(reorderEventEntry(items, 0, 2))).toEqual(["b", "c", "a", "d"]);
    expect(ids(reorderEventEntry(items, 3, 0))).toEqual(["d", "a", "b", "c"]);
  });
  it("leaves the list as it is for an index off either end", () => {
    expect(ids(reorderEventEntry(items, 1, 9))).toEqual(["a", "b", "c", "d"]);
    expect(ids(reorderEventEntry(items, -1, 0))).toEqual(["a", "b", "c", "d"]);
  });
});

describe("agendaItemsChanged", () => {
  const stored = [
    { id: "a1", text: "Vote", done: false },
    { id: "a2", text: "Rush recap", done: false },
  ];
  it("reads stored text as a save would normalize it", () => {
    expect(
      agendaItemsChanged(stored, [
        { id: "a1", text: "Vote ", done: false },
        stored[1]!,
      ]),
    ).toBe(false);
  });
  it("ignores check-offs", () => {
    expect(
      agendaItemsChanged([{ ...stored[0]!, done: true }, stored[1]!], stored),
    ).toBe(false);
  });
  it.each([
    ["an added item", [...stored, { id: "a3", text: "New", done: false }]],
    ["a removed item", [stored[0]!]],
    ["a moved item", [stored[1]!, stored[0]!]],
    ["a reworded item", [{ ...stored[0]!, text: "Revote" }, stored[1]!]],
  ])("sees %s", (_label, next) => {
    expect(agendaItemsChanged(next, stored)).toBe(true);
  });
});

describe("the agenda's outline (#6478)", () => {
  const item = (
    id: string,
    extra: Partial<EventAgendaItem> = {},
  ): EventAgendaItem => ({ id, text: id.toUpperCase(), done: false, ...extra });
  const ids = (items: EventAgendaItem[]) =>
    items.map((entry) => (entry.indented ? `-${entry.id}` : entry.id));

  it("reads the outline fields and leaves defaults out", () => {
    expect(
      readEventAgenda([
        { id: "a", text: "A", done: false, indented: false, section: "agenda" },
        { id: "b", text: "B", done: false, indented: true, tabled: true },
        { id: "c", text: "C", done: true, section: "new_business" },
        { id: "d", text: "D", done: false, section: "elsewhere", tabled: 1 },
      ]),
    ).toEqual([
      { id: "a", text: "A", done: false },
      { id: "b", text: "B", done: false, indented: true, tabled: true },
      { id: "c", text: "C", done: true, section: "new_business" },
      { id: "d", text: "D", done: false },
    ]);
  });

  it("puts New business last, un-indents the first of each part, and clears a tabled check", () => {
    expect(
      normalizeAgendaOutline([
        item("n1", { section: "new_business", indented: true }),
        item("a", { indented: true }),
        item("b", { indented: true, tabled: true, done: true }),
        item("n2", { section: "new_business", indented: true }),
      ]),
    ).toEqual([
      item("a"),
      item("b", { indented: true, tabled: true }),
      item("n1", { section: "new_business" }),
      item("n2", { section: "new_business", indented: true }),
    ]);
  });

  it("numbers each part as an outline, New business numbering on", () => {
    const agenda = [
      item("a"),
      item("a1", { indented: true }),
      item("a2", { indented: true }),
      item("b"),
      item("n", { section: "new_business" }),
      item("n1", { section: "new_business", indented: true }),
    ];
    expect(
      agendaOutlineRows(agenda, "agenda").map((row) => [
        row.item.id,
        row.depth,
        row.marker,
      ]),
    ).toEqual([
      ["a", 0, "1"],
      ["a1", 1, "a"],
      ["a2", 1, "b"],
      ["b", 0, "2"],
    ]);
    expect(
      agendaOutlineRows(agenda, "new_business").map((row) => row.marker),
    ).toEqual(["3", "a"]);
  });

  it("indents under the item above, one level deep, and outdents", () => {
    const agenda = [item("a"), item("b"), item("b1", { indented: true })];
    expect(canIndentAgendaItem(agenda, "a")).toBe(false);
    // b has a sub-item of its own, so it can't go a level down.
    expect(canIndentAgendaItem(agenda, "b")).toBe(false);
    expect(canIndentAgendaItem(agenda, "b1")).toBe(false);
    expect(ids(indentAgendaItem(agenda, "a"))).toEqual(["a", "b", "-b1"]);
    const flat = [item("a"), item("b"), item("n", { section: "new_business" })];
    expect(ids(indentAgendaItem(flat, "b"))).toEqual(["a", "-b", "n"]);
    // The first of New business has nothing in its part above it.
    expect(canIndentAgendaItem(flat, "n")).toBe(false);
    expect(canOutdentAgendaItem(agenda, "b1")).toBe(true);
    expect(ids(outdentAgendaItem(agenda, "b1"))).toEqual(["a", "b", "b1"]);
  });

  it("tables and un-tables an item, clearing its check", () => {
    const tabled = toggleAgendaTabled([item("a", { done: true })], "a");
    expect(tabled).toEqual([item("a", { tabled: true })]);
    expect(toggleAgendaTabled(tabled, "a")).toEqual([item("a")]);
    // Given a value, it sets the mark rather than flipping it (#6483).
    expect(toggleAgendaTabled(tabled, "a", true)).toEqual(tabled);
    // Taking the mark off keeps a check-off made since (#6483).
    expect(
      toggleAgendaTabled([item("a", { tabled: true, done: true })], "a", false),
    ).toEqual([item("a", { done: true })]);
  });

  it("adds to the end of either part", () => {
    const agenda = [item("a"), item("n", { section: "new_business" })];
    expect(ids(addAgendaItem(agenda, "B", "agenda", "b"))).toEqual([
      "a",
      "b",
      "n",
    ]);
    expect(
      addAgendaItem(agenda, " Late  item ", "new_business", "m").at(-1),
    ).toEqual({
      id: "m",
      text: "Late item",
      done: false,
      section: "new_business",
    });
  });

  it("leaves a removed parent's sub-items under the item above", () => {
    const agenda = [item("a"), item("b"), item("b1", { indented: true })];
    expect(ids(removeAgendaItem(agenda, "b"))).toEqual(["a", "-b1"]);
    expect(ids(removeAgendaItem(agenda.slice(1), "b"))).toEqual(["b1"]);
  });

  it("moves a parent with its sub-items, and a sub-item on its own", () => {
    const agenda = [
      item("a"),
      item("a1", { indented: true }),
      item("b"),
      item("c"),
      item("c1", { indented: true }),
    ];
    expect(ids(moveAgendaItem(agenda, "a", "b"))).toEqual([
      "b",
      "a",
      "-a1",
      "c",
      "-c1",
    ]);
    expect(ids(moveAgendaItem(agenda, "c", "a1"))).toEqual([
      "c",
      "-c1",
      "a",
      "-a1",
      "b",
    ]);
    expect(ids(moveAgendaItem(agenda, "a1", "c1"))).toEqual([
      "a",
      "b",
      "c",
      "-c1",
      "-a1",
    ]);
    // A sub-item dropped at the top comes out to the top level.
    expect(ids(moveAgendaItem(agenda, "c1", "a"))).toEqual([
      "c1",
      "a",
      "-a1",
      "b",
      "c",
    ]);
    // Never across the two parts.
    const parts = [item("a"), item("n", { section: "new_business" })];
    expect(moveAgendaItem(parts, "n", "a")).toEqual(parts);
  });

  it("steps an item one place for the keyboard, a parent past a whole group", () => {
    const agenda = [
      item("a"),
      item("a1", { indented: true }),
      item("b"),
      item("n", { section: "new_business" }),
    ];
    // Down from a parent passes its own sub-items and the next group.
    expect(ids(stepAgendaItem(agenda, "a", "down"))).toEqual([
      "b",
      "a",
      "-a1",
      "n",
    ]);
    expect(ids(stepAgendaItem(agenda, "b", "up"))).toEqual([
      "b",
      "a",
      "-a1",
      "n",
    ]);
    // A sub-item passes one row, taking the item above as its parent.
    expect(ids(stepAgendaItem(agenda, "a1", "down"))).toEqual([
      "a",
      "b",
      "-a1",
      "n",
    ]);
    // Never out of its part.
    expect(ids(stepAgendaItem(agenda, "b", "down"))).toEqual(ids(agenda));
    expect(ids(stepAgendaItem(agenda, "n", "up"))).toEqual(ids(agenda));
  });

  it("counts progress without the tabled items", () => {
    expect(
      agendaProgressLabel([
        item("a", { done: true }),
        item("b", { tabled: true }),
        item("c"),
      ]),
    ).toBe("1 of 2 done · 1 tabled");
    expect(agendaProgressLabel([item("a")])).toBe("0 of 1 done");
  });

  it("locks only the agenda's own part once started", () => {
    const stored = [
      item("a"),
      item("b"),
      item("n", { section: "new_business" }),
    ];
    // New business added to, reworded, nested and removed: open.
    expect(
      agendaItemsChanged(
        [...stored, item("m", { section: "new_business", indented: true })],
        stored,
      ),
    ).toBe(false);
    expect(agendaItemsChanged(stored.slice(0, 2), stored)).toBe(false);
    // Tabling is a check-off-style change.
    expect(agendaItemsChanged(toggleAgendaTabled(stored, "a"), stored)).toBe(
      false,
    );
    // Indenting, or moving an item out of the agenda's part: locked.
    expect(agendaItemsChanged(indentAgendaItem(stored, "b"), stored)).toBe(
      true,
    );
    expect(
      agendaItemsChanged(
        [stored[0]!, { ...stored[1]!, section: "new_business" }, stored[2]!],
        stored,
      ),
    ).toBe(true);
  });
});

describe("withKeptAgendaFields (#5186)", () => {
  it("puts a field this build doesn't read back on the item of the same id", () => {
    const stored = [
      { id: "a", text: "A", done: false, owner_id: "u-1" },
      { id: "b", text: "B", done: false },
    ];
    expect(
      withKeptAgendaFields(
        [
          { id: "b", text: "B", done: true },
          { id: "a", text: "A2", done: false },
        ],
        stored,
      ),
    ).toEqual([
      { id: "b", text: "B", done: true },
      { id: "a", text: "A2", done: false, owner_id: "u-1" },
    ]);
  });

  it("never brings back a field this build reads, or an item that was removed", () => {
    const stored = [
      { id: "a", text: "Old", done: true, indented: true, owner_id: "u-1" },
      { id: "gone", text: "Gone", done: false, owner_id: "u-2" },
    ];
    expect(
      withKeptAgendaFields([{ id: "a", text: "New", done: false }], stored),
    ).toEqual([{ id: "a", text: "New", done: false, owner_id: "u-1" }]);
  });

  it("returns the list as it is when nothing stored can't be read", () => {
    const next = [{ id: "a", text: "A", done: false }];
    expect(withKeptAgendaFields(next, undefined)).toEqual(next);
    expect(withKeptAgendaFields(next, [{ id: "a", text: "A" }])).toEqual(next);
  });
});

describe("withKeptEventAttachments (#5186)", () => {
  const link = (id: string) => ({
    id,
    kind: "link" as const,
    url: `https://${id}.example`,
    title: id,
  });
  const task = { id: "t1", kind: "task", task_id: "task-9" };

  it("keeps an entry of an unknown kind at its place in the stored list", () => {
    expect(
      withKeptEventAttachments(
        [link("l1"), link("l3")],
        [link("l1"), task, link("l2"), link("l3")],
      ),
    ).toEqual([link("l1"), task, link("l3")]);
  });

  it("puts one stored past the end of a shorter list last", () => {
    expect(
      withKeptEventAttachments([], [link("l1"), link("l2"), task]),
    ).toEqual([task]);
  });

  it("counts the entries it keeps", () => {
    expect(hiddenEventAttachmentCount([link("l1"), task, task])).toBe(2);
    expect(hiddenEventAttachmentCount(undefined)).toBe(0);
  });

  it("drops a malformed entry of a known kind, as the reader does", () => {
    const broken = { id: "x", kind: "document" };
    expect(
      withKeptEventAttachments([link("l1")], [link("l1"), broken]),
    ).toEqual([link("l1")]);
    expect(withKeptEventAttachments([link("l1")], "nope")).toEqual([
      link("l1"),
    ]);
  });
});
