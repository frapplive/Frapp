import { describe, expect, it } from "vitest";
import { councilNoticeView } from "./use-council-review";

const NOW = Date.parse("2026-12-22T21:00:00Z");
const council = (
  status: "waiting" | "asked" | "approved",
  over: { decided_at?: string | null; notify_email?: string | null } = {},
) => ({
  review: { status, decided_at: null, notify_email: null, ...over },
});

describe("the notice over a council's pages (#8756)", () => {
  it("says pending to everyone, and where they hear back to who started it", () => {
    expect(councilNoticeView(council("waiting"), false, NOW)).toMatchObject({
      kind: "pending",
      line: null,
    });
    expect(
      councilNoticeView(
        council("waiting", { notify_email: "jreyes@northfield.edu" }),
        true,
        NOW,
      )?.line,
    ).toBe("We'll email jreyes@northfield.edu when it's approved.");
  });

  it("asks only an officer for more; to a delegate it is still pending", () => {
    expect(councilNoticeView(council("asked"), true, NOW)).toMatchObject({
      kind: "asked",
      answers: true,
    });
    expect(councilNoticeView(council("asked"), false, NOW)).toMatchObject({
      kind: "pending",
      answers: false,
    });
  });

  it("says approved for a day, then nothing", () => {
    const at = (iso: string) =>
      councilNoticeView(council("approved", { decided_at: iso }), true, NOW);
    expect(at("2026-12-22T20:00:00Z")?.kind).toBe("approved");
    expect(at("2026-12-21T20:00:00Z")).toBeNull();
  });

  it("says nothing without a council or a review", () => {
    expect(councilNoticeView(undefined, true, NOW)).toBeNull();
    expect(councilNoticeView({ review: null }, true, NOW)).toBeNull();
  });
});
