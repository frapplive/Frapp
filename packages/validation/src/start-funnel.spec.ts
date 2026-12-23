import { describe, expect, it } from "vitest";
import {
  assertContentFreeProperties,
  CHAPTER_ALREADY_ON_FRAPP_CODE,
  COUNCIL_TITLE_TAKEN_CODE,
  COUNCIL_TYPE_TAKEN_CODE,
  SCHOOL_REFUSAL,
  START_FAILURE_REASONS,
  START_FIND_WAYS,
  START_FUNNEL_OUTCOMES,
  START_FUNNEL_STEPS,
  START_WAYS,
  startFailureReason,
  startFunnelEventName,
  startFunnelProperties,
} from "./index";

/** The shape `TrackEventDto` (apps/api) asks of an event's name. */
const EVENT_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

describe("start funnel (#8874)", () => {
  it("names each step's event start-<step>, as the events route accepts it", () => {
    expect(START_FUNNEL_STEPS.map(startFunnelEventName)).toEqual([
      "start-choose-way-in",
      "start-find-chapter",
      "start-describe-chapter",
      "start-choose-look",
      "start-open-chapter",
      "start-verify-school",
      "start-describe-council",
      "start-open-council",
    ]);
    for (const step of START_FUNNEL_STEPS) {
      expect(startFunnelEventName(step)).toMatch(EVENT_NAME);
    }
  });

  it("keeps only the fields a step and its outcome may carry", () => {
    const everything = {
      way: "paste-link",
      has_chapter: true,
      how: "by-hand",
      reason: "server",
    } as const;
    const carried = (
      step: (typeof START_FUNNEL_STEPS)[number],
      outcome: (typeof START_FUNNEL_OUTCOMES)[number],
    ) => startFunnelProperties({ step, outcome, ...everything });

    expect(carried("choose-way-in", "reached")).toEqual({
      outcome: "reached",
      has_chapter: true,
    });
    expect(carried("choose-way-in", "finished")).toEqual({
      outcome: "finished",
      way: "paste-link",
      has_chapter: true,
    });
    expect(carried("choose-way-in", "failed")).toEqual({
      outcome: "failed",
      has_chapter: true,
      reason: "server",
    });
    expect(carried("find-chapter", "reached")).toEqual({ outcome: "reached" });
    expect(carried("find-chapter", "finished")).toEqual({
      outcome: "finished",
      how: "by-hand",
    });
    for (const step of START_FUNNEL_STEPS.slice(2)) {
      expect(carried(step, "reached")).toEqual({ outcome: "reached" });
      expect(carried(step, "finished")).toEqual({ outcome: "finished" });
      expect(carried(step, "failed")).toEqual({
        outcome: "failed",
        reason: "server",
      });
    }
  });

  it("drops a value outside its closed set, so typed text never leaves", () => {
    const typed = "Cyprus-Rhodes University" as never;
    expect(
      startFunnelProperties({
        step: "choose-way-in",
        outcome: "finished",
        way: typed,
        has_chapter: typed,
      }),
    ).toEqual({ outcome: "finished" });
    expect(
      startFunnelProperties({
        step: "find-chapter",
        outcome: "finished",
        how: typed,
      }),
    ).toEqual({ outcome: "finished" });
    expect(
      startFunnelProperties({
        step: "open-chapter",
        outcome: "failed",
        reason: typed,
      }),
    ).toEqual({ outcome: "failed" });
  });

  it("never builds an event the analytics gate refuses", () => {
    for (const step of START_FUNNEL_STEPS)
      for (const outcome of START_FUNNEL_OUTCOMES)
        for (const way of START_WAYS)
          for (const how of START_FIND_WAYS)
            for (const reason of START_FAILURE_REASONS) {
              const event = {
                name: startFunnelEventName(step),
                properties: startFunnelProperties({
                  step,
                  outcome,
                  way,
                  how,
                  reason,
                  has_chapter: false,
                }),
              };
              expect(() => assertContentFreeProperties(event)).not.toThrow();
            }
  });

  it("classifies a failure without its error text", () => {
    const reason = (
      status: number | undefined,
      code: string | null = null,
      offline = false,
    ) => startFailureReason({ status, code, offline });

    expect(reason(409, CHAPTER_ALREADY_ON_FRAPP_CODE)).toBe("already_on_frapp");
    expect(reason(409, COUNCIL_TYPE_TAKEN_CODE)).toBe("already_on_frapp");
    expect(reason(409, SCHOOL_REFUSAL.unavailable)).toBe("not_set_up");
    expect(reason(409, COUNCIL_TITLE_TAKEN_CODE)).toBe("refused");
    expect(reason(400, SCHOOL_REFUSAL.wrongCode)).toBe("refused");
    expect(reason(403)).toBe("refused");
    expect(reason(410)).toBe("refused");
    expect(reason(429)).toBe("rate_limited");
    expect(reason(503)).toBe("server");
    expect(reason(undefined, null, true)).toBe("offline");
    expect(reason(undefined)).toBe("other");
    // An answer came, so the device wasn't offline.
    expect(reason(400, null, true)).toBe("refused");
  });
});
