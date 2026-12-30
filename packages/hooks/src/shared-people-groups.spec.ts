import { describe, expect, it } from "vitest";
import {
  sharedConversationFixture,
  sharedGroupFixture,
  sharedPersonFixture,
} from "./shared-conversation-fixtures";
import type {
  CouncilChannel,
  OutsideGroupChannel,
} from "./shared-conversations";
import {
  groupPeopleByChapter,
  rowsHeld,
  sharedPeopleGroups,
} from "./shared-people-groups";

const tenant = (id: string, name: string) => ({
  id,
  name,
  mark_text: null,
  color: "#1F4E79",
});
const data = {
  chapters: [
    tenant("chapter-1", "Alpha Test"),
    tenant("chapter-2", "Beta Test"),
    tenant("ifc", "State IFC"),
  ],
  people: [
    sharedPersonFixture("u-zed", { name: "Zed", chapter_id: "chapter-2" }),
    sharedPersonFixture("u-amy", { name: "amy" }),
    sharedPersonFixture("u-old", { name: "Old", here: false }),
    sharedPersonFixture("u-cal", {
      name: "Cal",
      chapter_id: "ifc",
      council: true,
      title: "VP Judicial",
    }),
  ],
};
const drawn = (...args: Parameters<typeof sharedPeopleGroups>) =>
  sharedPeopleGroups(...args).map(({ label, rows }) => [
    label,
    ...rows.map(({ name, line }) => `${name}: ${line}`),
  ]);

describe("sharedPeopleGroups", () => {
  it("lists who is here now, the council first, then by chapter", () => {
    expect(drawn(data, "President")).toEqual([
      ["Council", "Cal: VP Judicial"],
      ["Presidents", "amy: Alpha Test", "Zed: Beta Test"],
    ]);
  });

  it("sorts the chapters' officers by chapter, then name", () => {
    const people = [
      sharedPersonFixture("u-abe", { name: "Abe", chapter_id: "chapter-2" }),
      sharedPersonFixture("u-zoe", { name: "Zoe" }),
      sharedPersonFixture("u-ben", { name: "Ben" }),
    ];
    expect(drawn({ ...data, people }, "President")).toEqual([
      ["Presidents", "Ben: Alpha Test", "Zoe: Alpha Test", "Abe: Beta Test"],
    ]);
  });

  it("says the job too in the council's announcements", () => {
    expect(drawn(data, null)[1]).toEqual([
      "Officers",
      "amy: Alpha Test · President",
      "Zed: Beta Test · President",
    ]);
  });

  it("leaves out a group the search empties, and counts someone in two chapters once", () => {
    expect(drawn(data, "President", "ze")).toEqual([
      ["Presidents", "Zed: Beta Test"],
    ]);
    const twice = {
      ...data,
      people: [
        ...data.people,
        sharedPersonFixture("u-amy", {
          name: "amy",
          chapter_id: "chapter-2",
          here: false,
        }),
      ],
    };
    expect(drawn(twice, "President")).toEqual(drawn(data, "President"));
  });
});

describe("groupPeopleByChapter", () => {
  const listed = (query?: string) =>
    groupPeopleByChapter(data, "chapter-2", query).map(({ label, rows }) => [
      label,
      ...rows.map(({ name, line }) => `${name}: ${line}`),
    ]);

  it("lists the member's own chapter first, then the others by name", () => {
    expect(listed()).toEqual([
      ["Beta Test", "Zed: President"],
      ["Alpha Test", "amy: President"],
      ["State IFC", "Cal: VP Judicial"],
    ]);
    expect(listed("am")).toEqual([["Alpha Test", "amy: President"]]);
  });

  it("says nothing under someone with no job", () => {
    const people = [sharedPersonFixture("u-kim", { title: null })];
    expect(
      groupPeopleByChapter({ ...data, people }, "chapter-1")[0]?.rows,
    ).toMatchObject([{ user_id: "u-kim", line: null }]);
  });
});

describe("rowsHeld", () => {
  it("holds a council's officers over the chapters', and no heading with nobody", () => {
    const held = (over: object) =>
      rowsHeld(sharedConversationFixture("c", over) as CouncilChannel);
    expect(held({})).toEqual([2, 17]);
    expect(held({ council_officers: 0 })).toEqual([17]);
  });

  it("holds a group's rows under the headings its list will have", () => {
    // The API's order, and names that differ by their case and accents alone.
    const chapters = ["zeta", "éta", "mine", "Eta", "Beta"].map((id) => ({
      ...tenant(id, id === "mine" ? "Mu" : id),
      kind: "chapter" as const,
    }));
    const people = ["zeta", "Eta", "éta", "éta", "éta", "Beta", "Beta"].map(
      (chapter_id, at) =>
        sharedPersonFixture(`u-${at}`, { name: `Person ${at}`, chapter_id }),
    );
    const row = sharedGroupFixture("g", {
      chapters,
      people: people.map(({ user_id, name, avatar_url, chapter_id }) => ({
        user_id,
        name,
        avatar_url,
        chapter_id: chapter_id!,
      })),
      my_chapter_id: "mine",
    }) as OutsideGroupChannel;
    const listed = groupPeopleByChapter(
      {
        chapters,
        people: [...people, sharedPersonFixture("me", { chapter_id: "mine" })],
      },
      "mine",
    );
    expect(rowsHeld(row)).toEqual(listed.map(({ rows }) => rows.length));
    expect(rowsHeld(row)).toEqual([1, 2, 3, 1, 1]);
  });
});
