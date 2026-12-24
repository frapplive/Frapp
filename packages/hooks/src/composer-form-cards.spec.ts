import { describe, expect, it } from "vitest";
import {
  COMPOSER_CARD_WORDS,
  DEFAULT_POINT_WORDS,
  NO_BASE_ROLE_ENTRY,
  attendanceToWire,
  emptyAttendanceDraft,
  type EventAttendanceDraft,
} from "@repo/validation";
import type { EventInput } from "@repo/chat-core/dispatch";
import { eventFormComposerCard } from "./composer-form-cards";
import { waitingCardWarn } from "./use-event-reach";

const ALUMNI = "11111111-2222-4333-8444-555555555555";
const NEW_MEMBER = "0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f";
/** Whom the chapter's Events switches leave out of everything. */
const OFF = [ALUMNI, NO_BASE_ROLE_ENTRY];

/** What the box says over an event made here with this answer to Who's coming. */
function warnOf(attendance: EventAttendanceDraft): string | null {
  const input = {
    name: "Spring formal",
    start_time: "2027-03-06T19:00:00.000Z",
    end_time: "2027-03-06T23:00:00.000Z",
    ...attendanceToWire(attendance),
  } as EventInput;
  const card = eventFormComposerCard(
    input,
    attendance,
    undefined,
    DEFAULT_POINT_WORDS,
    new Date("2027-03-01T12:00:00.000Z"),
  );
  return (
    waitingCardWarn({
      card,
      event: null,
      document: undefined,
      onInvite: () => undefined,
    })?.line ?? null
  );
}

describe("a new event waiting in the box (#8816)", () => {
  const fresh = emptyAttendanceDraft(OFF);

  it("says nothing of whom the Events switches leave out anyway", () => {
    expect(warnOf(fresh)).toBeNull();
    expect(warnOf(emptyAttendanceDraft())).toBeNull();
    // Required of everyone still leaves nobody else out.
    expect(warnOf({ ...fresh, everyone: "required" })).toBeNull();
  });

  it("says nothing when one of them was invited after all", () => {
    expect(
      warnOf({ ...fresh, roles: { ...fresh.roles, [ALUMNI]: "optional" } }),
    ).toBeNull();
  });

  it.each<[string, EventAttendanceDraft]>([
    [
      "a role was left out",
      { ...fresh, roles: { ...fresh.roles, [NEW_MEMBER]: "not_invited" } },
    ],
    ["a person was left out", { ...fresh, people: { u2: "not_invited" } }],
    [
      "only some were invited",
      {
        ...fresh,
        everyone: "not_invited",
        roles: { [NEW_MEMBER]: "required" },
      },
    ],
  ])("warns when %s", (_label, attendance) => {
    expect(warnOf(attendance)).toBe(COMPOSER_CARD_WORDS.madeNotInvited);
  });
});
