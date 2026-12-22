import { describe, expect, it } from "vitest";
import { localIsoDate } from "@repo/formatting";
import { interestFormPath } from "@repo/validation";
import { rushCandidateFixture } from "./rush-fixtures";
import {
  RUSH_SIGNUPS_WORDS,
  rushSignupCodes,
  rushSignupsToday,
  rushSignupUrl,
} from "./rush-signups";

/** A local time `days` from today, so the day holds in Tokyo and in UTC. */
function at(days: number, hour: number, minute = 0): string {
  const when = new Date();
  when.setHours(hour, minute, 0, 0);
  when.setDate(when.getDate() + days);
  return when.toISOString();
}
const TODAY = localIsoDate(new Date());

describe("rushSignupCodes", () => {
  it("lists each code, then the link with no code, on interestFormPath", () => {
    const codes = rushSignupCodes({
      form: { slug: "k3mz8qpt2a", path: "/f/k3mz8qpt2a" } as never,
      labels: [
        { id: "l1", label: "quad-table", path: "/f/k3mz8qpt2a?src=quad-table" },
      ],
    });
    expect(codes).toEqual([
      {
        id: "l1",
        name: "quad-table",
        path: interestFormPath("k3mz8qpt2a", "quad-table"),
      },
      {
        id: null,
        name: RUSH_SIGNUPS_WORDS.noCode,
        path: "/f/k3mz8qpt2a",
      },
    ]);
    // The API's own path for the code is the same address.
    expect(codes[0]?.path).toBe("/f/k3mz8qpt2a?src=quad-table");
  });

  it("is empty with no form", () => {
    expect(rushSignupCodes({ form: null, labels: [] })).toEqual([]);
  });
});

describe("rushSignupsToday", () => {
  const signedUp = (id: string, when: string) =>
    rushCandidateFixture({
      id,
      origin: "pnm",
      sign_up: { at: when, class_year: null, referrer_name: null },
    });

  it("keeps today's form sign-ups, newest first, on this device's day", () => {
    const rows = [
      signedUp("a", at(0, 9)),
      rushCandidateFixture({ id: "b", created_at: at(0, 10) }),
      signedUp("c", at(-1, 23)),
      signedUp("d", at(0, 14)),
      // Just after midnight here: the day before in UTC east of Greenwich,
      // so a count by the UTC day would drop it in Tokyo.
      signedUp("e", at(0, 0, 30)),
      // Late last night here: today in UTC west of Greenwich.
      signedUp("f", at(-1, 23, 30)),
    ];
    expect(rushSignupsToday(rows, TODAY).map((r) => r.id)).toEqual([
      "d",
      "a",
      "e",
    ]);
  });

  it("counts one a member had added before they signed up, once merged", () => {
    const merged = {
      ...signedUp("a", at(0, 9)),
      origin: "manual" as const,
      created_at: at(-9, 12),
    };
    expect(rushSignupsToday([merged], TODAY)).toEqual([merged]);
  });

  it("reads a list kept from before the field as nobody", () => {
    const kept = { ...signedUp("a", at(0, 9)), sign_up: undefined };
    expect(rushSignupsToday([kept as never], TODAY)).toEqual([]);
  });
});

describe("rushSignupUrl", () => {
  it("puts the path on the origin", () => {
    expect(rushSignupUrl("https://frapp.live", "/f/x?src=y")).toBe(
      "https://frapp.live/f/x?src=y",
    );
  });
});
