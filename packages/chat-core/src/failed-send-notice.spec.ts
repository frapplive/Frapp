import { describe, expect, it, vi } from "vitest";
import { failedSendNotice } from "./failed-send-notice";

function harness() {
  let next = 1;
  const showing = new Map<number, { line: string; retry?: () => void }>();
  const resend = vi.fn();
  const notice = failedSendNotice(
    {
      show: (line, _track, retry) => {
        showing.clear();
        const id = next++;
        showing.set(id, { line, retry });
        return id;
      },
      dismiss: (id) => showing.delete(id),
    },
    resend,
  );
  return { notice, resend, now: () => [...showing.values()][0] ?? null };
}

const failure = {
  of: "forward:m1",
  line: "Couldn't forward",
  track: "t",
  retry: true,
};

describe("failedSendNotice (#8544)", () => {
  it("offers Try again while the same thing waits", () => {
    const h = harness();
    h.notice.waiting("forward:m1");
    h.notice.fail(failure);
    h.now()?.retry?.();
    expect(h.resend).toHaveBeenCalledTimes(1);
  });

  it("offers none for a failure that trying again can't fix", () => {
    const h = harness();
    h.notice.waiting("forward:m1");
    h.notice.fail({ ...failure, retry: false });
    expect(h.now()).toEqual({ line: "Couldn't forward", retry: undefined });
  });

  it("offers none once something else waits in the box", () => {
    const h = harness();
    h.notice.waiting("forward:m1");
    h.notice.waiting("reply:m2");
    h.notice.fail(failure);
    expect(h.now()).toEqual({ line: "Couldn't forward", retry: undefined });
  });

  it("comes down when what it was about is given up, or sent again", () => {
    const h = harness();
    h.notice.waiting("forward:m1");
    h.notice.fail(failure);
    h.notice.waiting("");
    expect(h.now()).toBeNull();
    h.notice.waiting("forward:m1");
    h.notice.fail(failure);
    h.notice.clear();
    expect(h.now()).toBeNull();
  });

  it("comes down with the composer, and a later failure has no Try again", () => {
    const h = harness();
    h.notice.waiting("forward:m1");
    h.notice.fail(failure);
    h.notice.close();
    expect(h.now()).toBeNull();
    h.notice.fail(failure);
    expect(h.now()).toEqual({ line: "Couldn't forward", retry: undefined });
  });
});
