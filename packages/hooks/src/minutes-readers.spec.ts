import { describe, expect, it } from "vitest";
import {
  minutesFiledIn,
  minutesReadersView,
  toggledReaders,
  type MinutesReadersDto,
} from "./minutes-readers";

const dto = (over: Partial<MinutesReadersDto> = {}): MinutesReadersDto => ({
  folder: { id: "f1", name: "Minutes / Chapter Meeting" },
  folder_open_to_everyone: false,
  readers_added: null,
  groups: [
    { entry: "role:new", label: "New members", count: 9, state: "invited_off" },
    { entry: "tier:top", label: "President", count: 1, state: "always" },
    { entry: "role:actives", label: "Actives", count: 37, state: "on_folder" },
    { entry: "role:alumni", label: "Alumni", count: 0, state: "not_invited" },
  ],
  total: 38,
  ...over,
});

describe("minutesReadersView", () => {
  it("names the folder's list with the server's count", () => {
    const view = minutesReadersView(dto());
    expect(view.pill).toBe("Actives · 38");
    expect(view.name).toBe("Actives");
    expect(view.open).toBe(false);
    expect(view.line).toBe("38 can read: Actives, President");
    expect(view.folderLine).toBe("Minutes / Chapter Meeting: Actives, President");
  });

  it("says who can read them, for the end of posted minutes", () => {
    const sentence = (over: Partial<MinutesReadersDto> = {}) =>
      minutesReadersView(dto(over)).sentence;
    expect(sentence({ folder_open_to_everyone: true })).toBe(
      "Everyone in the chapter can read it.",
    );
    expect(sentence()).toBe("Actives can read it.");
    expect(sentence({ readers_added: ["role:new"] })).toMatch(/can read it\.$/);
  });

  it("orders rows folder, always, added, invited-off, not invited", () => {
    const view = minutesReadersView(dto());
    expect(view.rows.map((row) => [row.entry, row.kind, row.ticked, row.tickable])).toEqual([
      ["role:actives", "folder", true, false],
      ["tier:top", "always", true, false],
      ["role:new", "invitedOff", false, true],
      ["role:alumni", "notInvited", false, false],
    ]);
    expect(view.rows[3]!.detail).toBe("Not invited");
  });

  it("adds a group this set adds, after the folder's", () => {
    const view = minutesReadersView(
      dto({
        readers_added: ["role:new"],
        groups: [
          { entry: "role:new", label: "New members", count: 9, state: "added" },
          { entry: "tier:top", label: "President", count: 1, state: "always" },
          { entry: "role:actives", label: "Actives", count: 37, state: "on_folder" },
        ],
        total: 47,
      }),
    );
    expect(view.pill).toBe("Actives and New members · 47");
    expect(view.line).toBe("47 can read: Actives, President, + New members");
    expect(view.added).toEqual(["role:new"]);
    expect(view.rows.find((row) => row.entry === "role:new")).toMatchObject({
      kind: "added",
      ticked: true,
      tickable: true,
    });
  });

  it("marks a folder open to the whole chapter", () => {
    const view = minutesReadersView(
      dto({ folder_open_to_everyone: true, total: 61 }),
    );
    expect(view.open).toBe(true);
    expect(view.pill).toBe("Everyone in the chapter · 61");
    expect(view.line).toBe("61 can read: Everyone in the chapter");
    // Every invited group already reads: none is offered to add.
    expect(view.rows.find((row) => row.entry === "role:new")).toMatchObject({
      kind: "folder",
      ticked: true,
      tickable: false,
    });
  });

  it("says a Minutes folder will be made before there is one", () => {
    const view = minutesReadersView(dto({ folder: null }));
    expect(view.folderLine).toBe("A new Minutes folder: Actives, President");
    expect(minutesFiledIn(view)).toBe("Minutes");
    expect(minutesFiledIn(minutesReadersView(dto()))).toBe(
      "Minutes / Chapter Meeting",
    );
  });

  it("names kept tiers alone when the folder lists nothing else", () => {
    const view = minutesReadersView(
      dto({
        groups: [{ entry: "tier:top", label: "President", count: 1, state: "always" }],
        total: 1,
      }),
    );
    expect(view.pill).toBe("President · 1");
  });

  it("names a removed role", () => {
    const view = minutesReadersView(
      dto({
        groups: [{ entry: "role:x", label: null, count: 2, state: "on_folder" }],
      }),
    );
    expect(view.rows[0]!.label).toBe("A removed role");
  });
});

describe("toggledReaders", () => {
  it("adds and takes off, and none is null", () => {
    expect(toggledReaders([], "role:new")).toEqual(["role:new"]);
    expect(toggledReaders(["role:new"], "role:new")).toBeNull();
    expect(toggledReaders(["role:a"], "role:b")).toEqual(["role:a", "role:b"]);
  });
});
