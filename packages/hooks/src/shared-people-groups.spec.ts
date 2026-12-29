import { describe, expect, it } from "vitest";
import { sharedPersonFixture } from "./shared-conversation-fixtures";
import { sharedPeopleGroups } from "./shared-people-groups";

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
