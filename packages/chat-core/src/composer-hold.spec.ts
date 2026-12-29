import { describe, expect, it } from "vitest";
import { composerHold } from "./composer-hold";

/** The box in the composer's place (#8299). */
describe("composerHold", () => {
  const NOW = new Date("2026-11-25T12:00:00.000Z");
  const general = { id: "ch-1", name: "general", type: "PUBLIC" };
  const timeout = { until: "2026-11-25T12:42:00.000Z" };

  it("says timed out with the time left, in every channel", () => {
    expect(
      composerHold({ timeout, mutes: [], channel: general, now: NOW }),
    ).toEqual({
      kind: "timeout",
      title: "Timed out",
      detail: "42 minutes left",
      label: "Timed out, 42 minutes left",
      endsAt: Date.parse(timeout.until),
    });
  });

  it("holds nothing in a DM or group DM, or once the timeout is over", () => {
    for (const type of ["DM", "GROUP_DM"]) {
      expect(
        composerHold({
          timeout,
          mutes: [{ channel_id: null }],
          channel: { ...general, type },
          now: NOW,
        }),
      ).toBeNull();
    }
    expect(
      composerHold({
        timeout,
        mutes: [],
        channel: general,
        now: new Date(timeout.until),
      }),
    ).toBeNull();
    expect(
      composerHold({ timeout: null, mutes: null, channel: general, now: NOW }),
    ).toBeNull();
  });

  it("says where a mute reaches, with no time, and only where it reaches", () => {
    const mutes = [{ channel_id: "ch-1" }];
    expect(
      composerHold({ timeout: null, mutes, channel: general, now: NOW }),
    ).toEqual({
      kind: "mute",
      title: "Muted in #general",
      detail: null,
      label: "Muted in #general",
      endsAt: null,
    });
    expect(
      composerHold({
        timeout: null,
        mutes,
        channel: { ...general, id: "ch-2" },
        now: NOW,
      }),
    ).toBeNull();
    expect(
      composerHold({
        timeout: null,
        mutes: [{ channel_id: null }],
        channel: { ...general, id: "ch-2" },
        now: NOW,
      })?.title,
    ).toBe("Muted in all channels");
  });

  it("puts a running timeout before a mute, and the mute after it ends", () => {
    const mutes = [{ channel_id: "ch-1" }];
    expect(
      composerHold({ timeout, mutes, channel: general, now: NOW })?.kind,
    ).toBe("timeout");
    expect(
      composerHold({
        timeout,
        mutes,
        channel: general,
        now: new Date("2026-11-25T13:00:00.000Z"),
      })?.kind,
    ).toBe("mute");
  });

  describe("a stop on writing to other chapters", () => {
    const presidents = { id: "sh-1", name: "Presidents", type: "COUNCIL_JOB" };
    const until = "2026-12-01T12:00:00.000Z";
    const hold = (over: Partial<Parameters<typeof composerHold>[0]>) =>
      composerHold({
        timeout: null,
        mutes: [],
        stopped: { until },
        channel: presidents,
        now: NOW,
        ...over,
      });

    it("says how long is left, or nothing about it until Frapp lifts it", () => {
      expect(hold({})).toEqual({
        kind: "stop",
        title: "You can't write to other chapters",
        detail: "6 days left",
        label: "You can't write to other chapters, 6 days left",
        endsAt: Date.parse(until),
      });
      expect(hold({ stopped: { until: null } })).toEqual({
        kind: "stop",
        title: "You can't write to other chapters",
        detail: null,
        label: "You can't write to other chapters",
        endsAt: null,
      });
    });

    it("is over at its end", () => {
      expect(hold({ now: new Date(until) })).toBeNull();
    });

    it("holds nothing in the chapter's own channels, whose timeout and mutes hold nothing here", () => {
      expect(hold({ channel: general })).toBeNull();
      expect(
        hold({ stopped: null, timeout, mutes: [{ channel_id: null }] }),
      ).toBeNull();
    });
  });
});
