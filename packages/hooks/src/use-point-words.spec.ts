import { describe, expect, it } from "vitest";
import { eventCardFacts, taskCardFacts } from "@repo/chat-core/card-lines";
import { directorySorts, DIRECTORY_WORDS } from "./directory-page";
import { eventPageFacts } from "./event-page";
import { EVENT_TYPES_WORDS, eventTypeDraftUnmet } from "./event-types-settings";
import { notificationKindLabel } from "./notification-rows";
import {
  PROFILE_RECORDS_WORDS,
  pointsRecord,
  studyLine,
} from "./profile-records";
import { notificationCategoryRows } from "./settings-notifications";
import { endedNotice, type StudySessionModel } from "./study/session";
import { taskPageFacts } from "./use-task-page";
import { pointWordsOf } from "./use-point-words";

/** A chapter that calls its points merits (#7551). */
const MERITS = { point: "merit", points: "merits" };
const POINTS = { point: "point", points: "points" };
const NOW = new Date("2026-12-10T12:00:00Z");

describe("the chapter's word for points across the new tree's copy (#7551)", () => {
  it("is read from the chapter, and a blank word reads points", () => {
    expect(
      pointWordsOf({
        org_archetype: "ifc",
        vocabulary: { point: "merit", points: "merits" },
      }),
    ).toEqual(MERITS);
    expect(
      pointWordsOf({
        org_archetype: "ifc",
        vocabulary: { point: "  ", points: "" },
      }),
    ).toEqual(POINTS);
  });

  it("words Profile's Points tab, one and many", () => {
    expect(PROFILE_RECORDS_WORDS.pointsUnit(1, MERITS)).toBe("merit");
    expect(PROFILE_RECORDS_WORDS.pointsUnit(164, MERITS)).toBe("merits");
    expect(PROFILE_RECORDS_WORDS.noPoints(MERITS)).toBe(
      "No merits yet this semester.",
    );
    expect(PROFILE_RECORDS_WORDS.theirPointsFailed(MERITS)).toBe(
      "Their merits didn't load",
    );
    const record = pointsRecord(
      {
        balance: 1,
        transactions: [
          {
            id: "a",
            amount: 1,
            description: "Chapter meeting",
            category: "ATTENDANCE",
          },
        ],
      },
      NOW,
      MERITS,
    );
    expect(record.lines[0]!.spoken).toMatch(/plus 1 merit$/);
  });

  it("says a study session that credited nothing in it", () => {
    const session: StudySessionModel = {
      id: "s",
      geofenceId: null,
      status: "EXPIRED",
      startTime: "2026-12-08T12:00:00Z",
      endTime: "2026-12-08T12:40:00Z",
      lastHeartbeatAt: "2026-12-08T12:40:00Z",
      pausedAt: null,
      totalForegroundMinutes: 40,
      pointsAwarded: false,
    };
    expect(studyLine(session, null, NOW, MERITS).noCredit?.detail).toMatch(
      /^No merits · /,
    );
    expect(endedNotice(session, MERITS)).toMatch(/No merits were awarded\.$/);
    expect(endedNotice({ ...session, status: "COMPLETED" }, MERITS)).toMatch(
      /^Session ended\. Your merits are on the way/,
    );
  });

  it("names the Directory's sort, its row, and a standing's figure in it", () => {
    const sorts = directorySorts({
      list: "actives",
      classWord: null,
      points: true,
      service: false,
      words: MERITS,
    });
    expect(sorts.map((sort) => sort.label)).toContain("Most merits");
    expect(
      directorySorts({
        list: "actives",
        classWord: null,
        points: true,
        service: false,
      }).map((sort) => sort.label),
    ).toContain("Most points");
    expect(DIRECTORY_WORDS.points(MERITS)).toBe("Merits");
  });

  it("names a points notice and its setting in it", () => {
    expect(notificationKindLabel("points", MERITS)).toBe("Merits");
    expect(notificationKindLabel("tasks", MERITS)).toBe("Task");
    const rows = notificationCategoryRows(["*"], { words: MERITS });
    expect(rows.find((row) => row.key === "points")?.label).toBe(
      "Merits you earn or lose",
    );
  });

  it("puts an event's and a task's points in it, on their page and card", () => {
    expect(eventPageFacts({ required: false, points: 1 }, MERITS)).toEqual([
      { kind: "points", word: "1 merit for coming", label: "1" },
    ]);
    expect(
      taskPageFacts(
        {
          series: null,
          due: null,
          proofKind: "none",
          points: 3,
          fixedDeadline: false,
        },
        MERITS,
      ),
    ).toEqual([{ kind: "points", word: "3 merits for doing it", label: "3" }]);
    expect(
      taskPageFacts(
        {
          series: null,
          due: null,
          proofKind: "none",
          points: 3,
          fixedDeadline: false,
        },
        POINTS,
      ),
    ).toEqual([{ kind: "points", word: "3 points for doing it", label: "3" }]);
    expect(
      taskCardFacts({ due: null, proofKind: "none", points: 2, words: MERITS }),
    ).toBe("2 merits");
    expect(
      eventCardFacts(
        {
          name: "Dinner",
          start_time: "2026-12-11T01:00:00Z",
          end_time: "2026-12-11T03:00:00Z",
          location: null,
          point_value: 1,
        } as never,
        NOW,
        MERITS,
      ),
    ).toMatch(/· 1 merit$/);
  });

  it("words the event types settings in it", () => {
    expect(EVENT_TYPES_WORDS.points(MERITS)).toBe("Merits");
    expect(
      EVENT_TYPES_WORDS.describe(
        { point_value: 1, is_mandatory: false },
        MERITS,
      ),
    ).toBe("1 merit");
    expect(
      eventTypeDraftUnmet(
        { name: "Social", points: "lots", required: false },
        null,
        [],
        MERITS,
      ),
    ).toBe("Merits must be a whole number of 0 or more.");
  });
});
