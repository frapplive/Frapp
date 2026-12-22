import { describe, expect, it, vi } from "vitest";
import {
  BETA_CHANNEL,
  createRingFollower,
  STABLE_CHANNEL,
  type RingPort,
} from "./follow-ring";

function port(
  channel: string | null,
  checkAndFetch: RingPort["checkAndFetch"] = async () => true,
) {
  const asked: string[] = [];
  const report = vi.fn();
  const check = vi.fn(checkAndFetch);
  const follower = createRingFollower({
    channel,
    askFor: (to) => asked.push(to),
    checkAndFetch: check,
    report,
  });
  return { follower, asked, check, report };
}

describe("createRingFollower", () => {
  it("moves a stable phone to beta, and a beta phone back", async () => {
    const stable = port(STABLE_CHANNEL);
    await stable.follower.follow("beta");
    expect(stable.asked).toEqual([BETA_CHANNEL]);
    expect(stable.check).toHaveBeenCalledTimes(1);

    const beta = port(BETA_CHANNEL);
    await beta.follower.follow("stable");
    expect(beta.asked).toEqual([STABLE_CHANNEL]);
  });

  it("leaves a phone already on its ring alone, and doesn't move it twice", async () => {
    const { follower, asked, check } = port(STABLE_CHANNEL);
    await follower.follow("stable");
    expect(check).not.toHaveBeenCalled();
    await follower.follow("beta");
    await follower.follow("beta");
    expect(asked).toEqual([BETA_CHANNEL]);
  });

  it("never moves another app's channel", async () => {
    for (const channel of ["staging", "preview", "", null]) {
      const { follower, asked } = port(channel);
      await follower.follow("beta");
      expect(asked, String(channel)).toEqual([]);
    }
  });

  // The next cold launch would otherwise run the store build's own JavaScript.
  it("stays on stable when beta holds nothing for this phone", async () => {
    const { follower, asked, report } = port(STABLE_CHANNEL, async () => false);
    await follower.follow("beta");
    expect(asked).toEqual([BETA_CHANNEL, STABLE_CHANNEL]);
    expect(report).not.toHaveBeenCalled();
  });

  it("goes back to stable even when stable has only the store build", async () => {
    const { follower, asked } = port(BETA_CHANNEL, async () => false);
    await follower.follow("stable");
    expect(asked).toEqual([STABLE_CHANNEL]);
  });

  it("undoes a move whose download failed, says so, and can try again", async () => {
    const failure = new Error("network");
    const { follower, asked, check, report } = port(BETA_CHANNEL);
    check.mockRejectedValueOnce(failure);
    await follower.follow("stable");
    expect(asked).toEqual([STABLE_CHANNEL, BETA_CHANNEL]);
    expect(report).toHaveBeenCalledWith(failure);
    await follower.follow("stable");
    expect(asked.at(-1)).toBe(STABLE_CHANNEL);
  });

  it("changes nothing when the phone refuses the other channel", async () => {
    const refused = new Error("header not embedded");
    const report = vi.fn();
    const checkAndFetch = vi.fn(async () => true);
    const askFor = vi.fn(() => {
      throw refused;
    });
    const follower = createRingFollower({
      channel: STABLE_CHANNEL,
      askFor,
      checkAndFetch,
      report,
    });
    await follower.follow("beta");
    expect(askFor).toHaveBeenCalledTimes(1);
    expect(checkAndFetch).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(refused);
  });

  // Going back would find nothing newer than what runs, and the next launch
  // would have only the other channel's update to turn down.
  it("moves once a launch, and the next launch follows the ring as it is then", async () => {
    let release!: (found: boolean) => void;
    const first = port(
      STABLE_CHANNEL,
      () => new Promise((resolve) => (release = resolve)),
    );
    void first.follower.follow("beta");
    const back = first.follower.follow("stable");
    await vi.waitFor(() => expect(first.asked).toEqual([BETA_CHANNEL]));
    release(true);
    await back;
    expect(first.asked).toEqual([BETA_CHANNEL]);
    expect(first.check).toHaveBeenCalledTimes(1);

    const next = port(BETA_CHANNEL);
    await next.follower.follow("stable");
    expect(next.asked).toEqual([STABLE_CHANNEL]);
  });
});
