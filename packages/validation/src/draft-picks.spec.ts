import { describe, expect, it } from "vitest";
import {
  draftPicksFrom,
  draftPicksIn,
  hasDraftPicks,
  NO_DRAFT_PICKS,
  NO_STORED_DRAFT,
  storedDraftFrom,
  storedDraftRecord,
  taskPicksOf,
  withTaskPicks,
} from "./draft-picks";
import { withRecordPicksApplied } from "./record-mention";

const RILEY = { user_id: "u-riley", label: "Riley Park" };
const VENUE = {
  kind: "task" as const,
  id: "task-venue",
  label: "+Book the venue",
};

describe("draftPicksFrom", () => {
  it("reads what was stored", () => {
    const stored = JSON.parse(
      JSON.stringify({ people: [RILEY], links: [VENUE] }),
    ) as unknown;
    expect(draftPicksFrom(stored)).toEqual({ people: [RILEY], links: [VENUE] });
  });

  it.each([undefined, null, "words", 3, [], {}, { people: "x", links: 4 }])(
    "reads %j as nothing picked",
    (value) => {
      expect(draftPicksFrom(value)).toBe(NO_DRAFT_PICKS);
    },
  );

  it("drops the entries that aren't picks and keeps the rest", () => {
    expect(
      draftPicksFrom({
        people: [RILEY, null, { user_id: 7, label: "x" }, { label: "y" }],
        links: [
          { kind: "task", id: "", label: "+x" },
          VENUE,
          "task",
          { kind: "task", id: "t", label: 4 },
        ],
      }),
    ).toEqual({ people: [RILEY], links: [VENUE] });
  });

  it("carries nothing but the fields a pick has", () => {
    const read = draftPicksFrom({
      people: [],
      links: [{ ...VENUE, title: "secret" }],
    });
    expect(read.links).toEqual([VENUE]);
  });

  it("leaves out a kind of pick it doesn't know rather than failing", () => {
    // A later build may store more kinds beside these two.
    expect(
      draftPicksFrom({ people: [RILEY], links: [], events: [{ id: "e" }] }),
    ).toEqual({ people: [RILEY], links: [] });
  });
});

describe("draftPicksIn", () => {
  it("keeps the picks the words still hold", () => {
    const picks = { people: [RILEY], links: [VENUE] };
    expect(draftPicksIn("@Riley Park can you +Book the venue?", picks)).toEqual(
      picks,
    );
  });

  it("drops a task whose label was erased or edited", () => {
    const picks = { people: [], links: [VENUE] };
    expect(draftPicksIn("Book the venue", picks)).toBe(NO_DRAFT_PICKS);
    expect(draftPicksIn("+Book the venues", picks)).toBe(NO_DRAFT_PICKS);
  });

  it("drops a person whose name was taken back out", () => {
    expect(
      draftPicksIn("never mind +Book the venue", {
        people: [RILEY],
        links: [VENUE],
      }),
    ).toEqual({ people: [], links: [VENUE] });
  });

  it("keeps two copies with one title, each its own task, in the order picked", () => {
    const first = {
      kind: "task" as const,
      id: "copy-1",
      label: "+Clean kitchen",
    };
    const second = {
      kind: "task" as const,
      id: "copy-2",
      label: "+Clean kitchen",
    };
    const body = "+Clean kitchen and +Clean kitchen";
    const kept = draftPicksIn(body, { people: [], links: [first, second] });
    expect(kept.links).toEqual([first, second]);
    // What comes back from storage sends what the live draft would have.
    expect(withRecordPicksApplied(body, kept.links)).toBe(
      withRecordPicksApplied(body, [first, second]),
    );
  });

  it("keeps the newest picks of a label that stands fewer times than it was picked", () => {
    // Picked, erased, picked again as the other copy: the second stands.
    const first = {
      kind: "task" as const,
      id: "copy-1",
      label: "+Clean kitchen",
    };
    const second = {
      kind: "task" as const,
      id: "copy-2",
      label: "+Clean kitchen",
    };
    expect(
      draftPicksIn("+Clean kitchen", { people: [], links: [first, second] })
        .links,
    ).toEqual([second]);
  });

  it("holds nothing for an empty draft", () => {
    expect(draftPicksIn("", { people: [RILEY], links: [VENUE] })).toBe(
      NO_DRAFT_PICKS,
    );
  });
});

describe("hasDraftPicks", () => {
  it("says whether anything is picked", () => {
    expect(hasDraftPicks(NO_DRAFT_PICKS)).toBe(false);
    expect(hasDraftPicks({ people: [RILEY], links: [] })).toBe(true);
    expect(hasDraftPicks({ people: [], links: [VENUE] })).toBe(true);
  });
});

describe("a stored draft", () => {
  it("is written as its words and only the picks they still hold", () => {
    expect(
      storedDraftRecord("+Book the venue", { people: [RILEY], links: [VENUE] }),
    ).toEqual({
      body: "+Book the venue",
      picks: { people: [], links: [VENUE] },
    });
  });

  it("is written without a picks field when nothing is picked", () => {
    expect(storedDraftRecord("plain words", NO_DRAFT_PICKS)).toEqual({
      body: "plain words",
    });
    expect(
      storedDraftRecord("never mind", { people: [RILEY], links: [VENUE] }),
    ).toEqual({ body: "never mind" });
  });

  it("round-trips through JSON", () => {
    const record = storedDraftRecord("@Riley Park +Book the venue", {
      people: [RILEY],
      links: [VENUE],
    });
    expect(storedDraftFrom(JSON.parse(JSON.stringify(record)))).toEqual({
      body: "@Riley Park +Book the venue",
      picks: { people: [RILEY], links: [VENUE] },
    });
  });

  it.each([undefined, null, "words", [], {}, { body: 7 }, { body: "" }])(
    "reads %j as no draft",
    (record) => {
      expect(storedDraftFrom(record)).toBe(NO_STORED_DRAFT);
    },
  );

  it("keeps the newest task picks of a record holding too many", () => {
    const tasks = Array.from({ length: 60 }, (_, i) => ({
      kind: "task" as const,
      id: `task-${i}`,
      label: `+Task ${i}`,
    }));
    const read = draftPicksFrom({ people: [], links: tasks }).links;
    expect(read).toHaveLength(50);
    expect(read.at(-1)).toEqual(tasks.at(-1));
  });
});

describe("the phone's task picks, as links", () => {
  const TASK = { task_id: "task-venue", label: "+Book the venue" };
  const EVENT = { kind: "event" as const, id: "ev-1", label: "+Formal" };

  it("reads the task links as task picks, and no other kind", () => {
    expect(taskPicksOf({ people: [], links: [EVENT, VENUE] })).toEqual([TASK]);
  });

  it("writes task picks back as links, keeping the people and other kinds", () => {
    expect(withTaskPicks({ people: [RILEY], links: [EVENT] }, [TASK])).toEqual({
      people: [RILEY],
      links: [EVENT, VENUE],
    });
  });
});

describe("a draft's role picks (#7614)", () => {
  const role = {
    kind: "role" as const,
    id: "6f1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e0f",
    label: "Social Chairs",
  };

  it("reads them back from storage, and leaves them out where none were kept", () => {
    expect(
      draftPicksFrom({ people: [], links: [], roles: [role, { kind: "x" }] }),
    ).toEqual({ people: [], links: [], roles: [role] });
    expect(draftPicksFrom({ people: [], links: [] })).toBe(NO_DRAFT_PICKS);
    expect(hasDraftPicks({ people: [], links: [], roles: [role] })).toBe(true);
  });

  it("keeps the ones the words still write", () => {
    const picks = { people: [], links: [], roles: [role] };
    expect(draftPicksIn("@Social Chairs at 7", picks)).toEqual(picks);
    expect(draftPicksIn("at 7", picks)).toBe(NO_DRAFT_PICKS);
  });
});
