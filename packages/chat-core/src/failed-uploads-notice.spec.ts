import { describe, expect, it, vi } from "vitest";
import { COMPOSER_WORDS } from "@repo/validation";
import {
  failedUploadsNotice,
  type FailedUpload,
} from "./failed-uploads-notice";

function harness() {
  let next = 1;
  let showing: { id: number; line: string; retryAll?: () => void } | null =
    null;
  const said: string[] = [];
  const retry = vi.fn();
  const notice = failedUploadsNotice(
    {
      show: (line, retryAll) => {
        said.push(line);
        showing = { id: next++, line, retryAll };
        return showing.id;
      },
      dismiss: (id) => {
        if (showing?.id !== id) return false;
        showing = null;
        return true;
      },
    },
    retry,
  );
  return {
    notice,
    said,
    retry,
    now: () => showing,
    closedByMember: () => {
      showing = null;
    },
  };
}

const photos = (...keys: string[]): FailedUpload[] =>
  keys.map((key) => ({ key, photo: true }));
const { photosFailed, filesFailed, uploadFailed, moreFailed } = COMPOSER_WORDS;

describe("failedUploadsNotice (#8544)", () => {
  it("says the count once, and again only when more fail", () => {
    const h = harness();
    h.notice.update(photos("a"));
    h.notice.update(photos("a"));
    h.notice.update(photos("a", "b", "c"));
    expect(h.said).toEqual([photosFailed(1), photosFailed(3)]);
  });

  it("says files once a document is among them", () => {
    const h = harness();
    h.notice.update([...photos("a"), { key: "b", photo: false }]);
    expect(h.said).toEqual([filesFailed(2)]);
  });

  it("retries every failed upload from one Try again", () => {
    const h = harness();
    h.notice.update(photos("a", "b"));
    h.now()?.retryAll?.();
    expect(h.retry.mock.calls).toEqual([["a"], ["b"]]);
  });

  it("says nothing halfway through a Try again, though each is retried in turn", () => {
    const h = harness();
    h.notice.update(photos("a", "b", "c"));
    const left = ["a", "b", "c"];
    h.retry.mockImplementation((key: string) => {
      left.splice(left.indexOf(key), 1);
      h.notice.update(photos(...left));
    });
    h.now()?.retryAll?.();
    expect(h.said).toEqual([photosFailed(3)]);
    expect(h.now()).toBeNull();
  });

  it("comes down by itself once nothing has failed", () => {
    const h = harness();
    h.notice.update(photos("a"));
    h.notice.update([]);
    expect(h.now()).toBeNull();
  });

  it("brings a showing toast up to date when fewer have failed, and leaves a closed one closed", () => {
    const h = harness();
    h.notice.update(photos("a", "b", "c"));
    h.notice.update(photos("a", "b"));
    expect(h.said).toEqual([photosFailed(3), photosFailed(2)]);
    h.closedByMember();
    h.notice.update(photos("a"));
    expect(h.said).toHaveLength(2);
  });

  it("says why one was refused, by its name, with no Try again", () => {
    const h = harness();
    h.notice.refused({ name: "plan.pdf", photo: false, why: "Too large." });
    expect(h.now()?.line).toBe(`${uploadFailed("plan.pdf")}. Too large.`);
    expect(h.now()?.retryAll).toBeUndefined();
  });

  it("says one reason once for everything it refused", () => {
    const h = harness();
    h.notice.refused({ photo: true, why: "Too large." });
    h.notice.refused({ photo: true, why: "Too large." });
    expect(h.now()?.line).toBe(`${photosFailed(2)}. Too large.`);
  });

  it("keeps a refusal and the ones to try again in the one toast, whichever came first", () => {
    for (const refusedFirst of [true, false]) {
      const h = harness();
      const refuse = () => h.notice.refused({ photo: true, why: "Too large." });
      if (refusedFirst) refuse();
      h.notice.update(photos("a", "b"));
      if (!refusedFirst) refuse();
      expect(h.now()?.line).toBe(
        `${photosFailed(1)}. Too large. ${moreFailed(2)}`,
      );
      h.now()?.retryAll?.();
      expect(h.retry).toHaveBeenCalledTimes(2);
      // The two are tried again: why the other was refused is still unread.
      h.notice.update([]);
      expect(h.now()?.line).toBe(`${photosFailed(1)}. Too large.`);
      expect(h.now()?.retryAll).toBeUndefined();
    }
  });

  it("doesn't say again what the member closed", () => {
    const h = harness();
    h.notice.update(photos("a"));
    h.closedByMember();
    h.notice.refused({ photo: true, why: "Too large." });
    expect(h.now()?.line).toBe(`${photosFailed(1)}. Too large.`);
    h.closedByMember();
    h.notice.update(photos("a", "b"));
    expect(h.now()?.line).toBe(photosFailed(2));
  });

  it("takes its toast down when the composer goes", () => {
    const h = harness();
    h.notice.update(photos("a"));
    h.notice.close();
    expect(h.now()).toBeNull();
  });
});
