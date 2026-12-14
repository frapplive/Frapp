import { afterEach, describe, expect, it, vi } from "vitest";
import type { AskSource } from "./ask";

const betaOff = vi.hoisted(() => ({ keys: ["dues"] as string[] }));
vi.mock("./beta-off-modules", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./beta-off-modules")>()),
  isBetaOffModule: (key: string) => betaOff.keys.includes(key),
}));

import {
  askSourceBackworkId,
  askSourceIsMessage,
  askSourceOpenTarget,
  canOpenAskSource,
} from "./ask-source-open";

function source(target: AskSource["target"]): AskSource {
  return {
    id: "s1",
    kind: "document",
    title: "Bylaws",
    detail: null,
    date: null,
    target,
  };
}

afterEach(() => {
  betaOff.keys = ["dues"];
});

describe("askSourceOpenTarget", () => {
  it("passes every known target through", () => {
    expect(
      askSourceOpenTarget(
        source({ type: "document", document_id: "d1", page: 3 }),
      ),
    ).toEqual({ type: "document", document_id: "d1", page: 3 });
    expect(
      askSourceOpenTarget(source({ type: "meeting", meeting_id: "m1" })),
    ).toEqual({ type: "meeting", meeting_id: "m1" });
    expect(
      askSourceOpenTarget(source({ type: "page", page: "standings" })),
    ).toEqual({ type: "page", page: "standings" });
  });

  it("opens nothing for Dues, beta-off or not: it has no front end (#7928)", () => {
    const dues = source({ type: "page", page: "dues" });
    expect(askSourceOpenTarget(dues)).toBeNull();
    expect(canOpenAskSource(dues)).toBe(false);
    betaOff.keys = [];
    expect(askSourceOpenTarget(dues)).toBeNull();
    expect(canOpenAskSource(dues)).toBe(false);
  });

  it("opens nothing for a page whose module is off for the beta", () => {
    const points = source({ type: "page", page: "points" });
    betaOff.keys = ["points"];
    expect(askSourceOpenTarget(points)).toBeNull();
    betaOff.keys = [];
    expect(askSourceOpenTarget(points)).toEqual({
      type: "page",
      page: "points",
    });
  });

  it("opens nothing for a target this build doesn't know", () => {
    expect(canOpenAskSource(source({ type: "poll", poll_id: "p1" }))).toBe(
      false,
    );
    expect(canOpenAskSource(source(null))).toBe(false);
    expect(canOpenAskSource(source({ type: "page", page: "nowhere" }))).toBe(
      false,
    );
  });
});

describe("askSourceBackworkId and askSourceIsMessage", () => {
  it("name a backwork file and a chat message, and nothing else", () => {
    const backwork = source({ type: "backwork", backwork_id: "b1" });
    const message = source({
      type: "message",
      channel_id: "c1",
      message_id: "m1",
    });
    expect(askSourceBackworkId(backwork)).toBe("b1");
    expect(askSourceBackworkId(message)).toBeNull();
    expect(askSourceIsMessage(message)).toBe(true);
    expect(askSourceIsMessage(backwork)).toBe(false);
  });
});
