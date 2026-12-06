import { describe, expect, it } from "vitest";
import {
  draftPicksFrom,
  draftPicksIn,
  hasDraftPicks,
  NO_DRAFT_PICKS,
  NO_STORED_DRAFT,
  storedDraftFrom,
  storedDraftRecord,
} from "./draft-picks";
import { withTaskPicksApplied } from "./task-mention";

const RILEY = { user_id: "u-riley", label: "Riley Park" };
const VENUE = { task_id: "task-venue", label: "+Book the venue" };

describe("draftPicksFrom", () => {
  it("reads what was stored", () => {
    const stored = JSON.parse(
      JSON.stringify({ people: [RILEY], tasks: [VENUE] }),
    ) as unknown;
    expect(draftPicksFrom(stored)).toEqual({ people: [RILEY], tasks: [VENUE] });
  });

  it.each([undefined, null, "words", 3, [], {}, { people: "x", tasks: 4 }])(
    "reads %j as nothing picked",
    (value) => {
      expect(draftPicksFrom(value)).toBe(NO_DRAFT_PICKS);
    },
  );

  it("drops the entries that aren't picks and keeps the rest", () => {
    expect(
      draftPicksFrom({
        people: [RILEY, null, { user_id: 7, label: "x" }, { label: "y" }],
        tasks: [
          { task_id: "", label: "+x" },
          VENUE,
          "task",
          { task_id: "t", label: 4 },
        ],
      }),
    ).toEqual({ people: [RILEY], tasks: [VENUE] });
  });

  it("carries nothing but the fields a pick has", () => {
    const read = draftPicksFrom({
      people: [],
      tasks: [{ ...VENUE, title: "secret" }],
    });
    expect(read.tasks).toEqual([VENUE]);
  });

  it("leaves out a kind of pick it doesn't know rather than failing", () => {
    // A later build may store more kinds beside these two.
    expect(
      draftPicksFrom({ people: [RILEY], tasks: [], events: [{ id: "e" }] }),
    ).toEqual({ people: [RILEY], tasks: [] });
  });
});

describe("draftPicksIn", () => {
  it("keeps the picks the words still hold", () => {
    const picks = { people: [RILEY], tasks: [VENUE] };
    expect(draftPicksIn("@Riley Park can you +Book the venue?", picks)).toEqual(
      picks,
    );
  });

  it("drops a task whose label was erased or edited", () => {
    const picks = { people: [], tasks: [VENUE] };
    expect(draftPicksIn("Book the venue", picks)).toBe(NO_DRAFT_PICKS);
    expect(draftPicksIn("+Book the venues", picks)).toBe(NO_DRAFT_PICKS);
  });

  it("drops a person whose name was taken back out", () => {
    expect(
      draftPicksIn("never mind +Book the venue", {
        people: [RILEY],
        tasks: [VENUE],
      }),
    ).toEqual({ people: [], tasks: [VENUE] });
  });

  it("keeps two copies with one title, each its own task, in the order picked", () => {
    const first = { task_id: "copy-1", label: "+Clean kitchen" };
    const second = { task_id: "copy-2", label: "+Clean kitchen" };
    const body = "+Clean kitchen and +Clean kitchen";
    const kept = draftPicksIn(body, { people: [], tasks: [first, second] });
    expect(kept.tasks).toEqual([first, second]);
    // What comes back from storage sends what the live draft would have.
    expect(withTaskPicksApplied(body, kept.tasks)).toBe(
      withTaskPicksApplied(body, [first, second]),
    );
  });

  it("keeps the newest picks of a label that stands fewer times than it was picked", () => {
    // Picked, erased, picked again as the other copy: the second stands.
    const first = { task_id: "copy-1", label: "+Clean kitchen" };
    const second = { task_id: "copy-2", label: "+Clean kitchen" };
    expect(
      draftPicksIn("+Clean kitchen", { people: [], tasks: [first, second] })
        .tasks,
    ).toEqual([second]);
  });

  it("holds nothing for an empty draft", () => {
    expect(draftPicksIn("", { people: [RILEY], tasks: [VENUE] })).toBe(
      NO_DRAFT_PICKS,
    );
  });
});

describe("hasDraftPicks", () => {
  it("says whether anything is picked", () => {
    expect(hasDraftPicks(NO_DRAFT_PICKS)).toBe(false);
    expect(hasDraftPicks({ people: [RILEY], tasks: [] })).toBe(true);
    expect(hasDraftPicks({ people: [], tasks: [VENUE] })).toBe(true);
  });
});

describe("a stored draft", () => {
  it("is written as its words and only the picks they still hold", () => {
    expect(
      storedDraftRecord("+Book the venue", { people: [RILEY], tasks: [VENUE] }),
    ).toEqual({ body: "+Book the venue", picks: { people: [], tasks: [VENUE] } });
  });

  it("is written without a picks field when nothing is picked", () => {
    expect(storedDraftRecord("plain words", NO_DRAFT_PICKS)).toEqual({
      body: "plain words",
    });
    expect(
      storedDraftRecord("never mind", { people: [RILEY], tasks: [VENUE] }),
    ).toEqual({ body: "never mind" });
  });

  it("round-trips through JSON", () => {
    const record = storedDraftRecord("@Riley Park +Book the venue", {
      people: [RILEY],
      tasks: [VENUE],
    });
    expect(storedDraftFrom(JSON.parse(JSON.stringify(record)))).toEqual({
      body: "@Riley Park +Book the venue",
      picks: { people: [RILEY], tasks: [VENUE] },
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
      task_id: `task-${i}`,
      label: `+Task ${i}`,
    }));
    const read = draftPicksFrom({ people: [], tasks }).tasks;
    expect(read).toHaveLength(50);
    expect(read.at(-1)).toEqual(tasks.at(-1));
  });
});
