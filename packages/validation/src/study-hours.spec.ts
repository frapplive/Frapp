import { describe, expect, it } from "vitest";
import {
  STUDY_MARK_MINUTES_MAX,
  STUDY_REQUIREMENT_MINUTES_MAX,
  isStudyRequirementMinutes,
  studyMarkChoices,
  studySessionMinutes,
} from "./study-hours";

const timed = (start: string, end: string) => ({
  timing: "timed",
  start_time: start,
  end_time: end,
});

describe("studySessionMinutes", () => {
  it("is the session's own length", () => {
    expect(
      studySessionMinutes(
        timed("2027-01-18T00:00:00Z", "2027-01-18T02:00:00Z"),
      ),
    ).toBe(120);
  });

  it("is an hour for an event set by day, whose stored times are midnights", () => {
    expect(
      studySessionMinutes({
        ...timed("2027-01-18T05:00:00Z", "2027-01-19T05:00:00Z"),
        timing: "all_day",
      }),
    ).toBe(60);
  });

  it("never passes the most one mark can give", () => {
    expect(
      studySessionMinutes(
        timed("2027-01-18T00:00:00Z", "2027-01-20T00:00:00Z"),
      ),
    ).toBe(STUDY_MARK_MINUTES_MAX);
  });

  it("is an hour when the times make no length", () => {
    expect(
      studySessionMinutes(
        timed("2027-01-18T02:00:00Z", "2027-01-18T02:00:00Z"),
      ),
    ).toBe(60);
  });
});

describe("studyMarkChoices", () => {
  it("steps by the half hour up to the whole session", () => {
    expect(studyMarkChoices(120)).toEqual([30, 60, 90, 120]);
  });

  it("keeps an odd length as the last choice", () => {
    expect(studyMarkChoices(75)).toEqual([30, 60, 75]);
    expect(studyMarkChoices(20)).toEqual([20]);
  });

  it("steps by the hour past four hours", () => {
    expect(studyMarkChoices(300)).toEqual([60, 120, 180, 240, 300]);
  });
});

describe("isStudyRequirementMinutes", () => {
  it("takes whole minutes from one to the most", () => {
    expect(isStudyRequirementMinutes(90)).toBe(true);
    expect(isStudyRequirementMinutes(STUDY_REQUIREMENT_MINUTES_MAX)).toBe(true);
    expect(isStudyRequirementMinutes(0)).toBe(false);
    expect(isStudyRequirementMinutes(1.5)).toBe(false);
    expect(isStudyRequirementMinutes(STUDY_REQUIREMENT_MINUTES_MAX + 1)).toBe(
      false,
    );
    expect(isStudyRequirementMinutes(null)).toBe(false);
  });
});
