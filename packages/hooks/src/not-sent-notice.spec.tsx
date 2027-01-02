/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FilesFailedNotice } from "@repo/chat-core/sending-files";
import { MESSAGE_WORDS } from "@repo/validation";
import { claimViewedChannel } from "./chat-activity";
import { useNotSentNotice } from "./not-sent-notice";

const reads = vi.hoisted(() => ({
  channels: undefined as unknown[] | undefined,
}));
vi.mock("./shared-conversations", () => ({
  useAllChannels: () => ({ data: reads.channels }),
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    byId: { u2: "Jordan Ellis" },
  }),
}));
vi.mock("./use-user", () => ({ useViewerUserId: () => "u1" }));

const CHANNELS = [
  { id: "general", name: "general", type: "PUBLIC" },
  { id: "dm", name: "", type: "DM", member_ids: ["u1", "u2"] },
];

/** The notice, listening to a store the test fails messages in. */
function listening() {
  const hearers = new Set<(notice: FilesFailedNotice) => (() => void) | void>();
  let shown = 0;
  const say = vi.fn<(said: { line: string; retry?: () => void }) => number>(
    () => ++shown,
  );
  const dismiss = vi.fn();
  const view = renderHook(() =>
    useNotSentNotice(
      {
        onFailed: (hear) => {
          hearers.add(hear);
          return () => void hearers.delete(hear);
        },
      },
      { say, dismiss },
    ),
  );
  return {
    ...view,
    say,
    dismiss,
    hearers,
    /** Fails one, and answers what takes back all that was said of it. */
    fail: (channelId: string, retry: (() => void) | null = () => {}) => {
      const over = [...hearers].map((hear) =>
        hear({ channelId, clientId: "c1", retry }),
      );
      return () => over.forEach((end) => end?.());
    },
  };
}

beforeEach(() => void (reads.channels = CHANNELS));
afterEach(() => vi.restoreAllMocks());

describe("a message whose files didn't go up, said away from its conversation (#9543)", () => {
  it("names the channel or the person, and offers another try", () => {
    const { say, fail } = listening();
    const retry = vi.fn();
    fail("general", retry);
    fail("dm", retry);
    expect(say.mock.calls.map(([said]) => said.line)).toEqual([
      MESSAGE_WORDS.notSentIn("#general"),
      MESSAGE_WORDS.notSentTo("Jordan Ellis"),
    ]);
    say.mock.calls[0]![0].retry!();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("goes once the message is tried again or is gone, and no other goes with it", () => {
    const { dismiss, fail } = listening();
    const over = fail("general");
    fail("dm");
    expect(dismiss).not.toHaveBeenCalled();
    over();
    expect(dismiss.mock.calls).toEqual([[1]]);
  });

  it("goes as its conversation opens, where the message says it", () => {
    const { dismiss, fail } = listening();
    const over = fail("general");
    fail("dm");
    claimViewedChannel("general")();
    expect(dismiss.mock.calls).toEqual([[1]]);
    over();
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it("offers no other try when none can work", () => {
    const { say, fail } = listening();
    fail("general", null);
    expect(say.mock.calls[0]![0].retry).toBeUndefined();
  });

  it("says nothing of the conversation on screen, where the message says it", () => {
    const { say, fail } = listening();
    const leave = claimViewedChannel("general");
    fail("general");
    expect(say).not.toHaveBeenCalled();
    leave();
    fail("general");
    expect(say).toHaveBeenCalledTimes(1);
  });

  it("says nothing of either of two conversations on screen", () => {
    const { say, fail } = listening();
    const leave = [claimViewedChannel("general"), claimViewedChannel("dm")];
    fail("general");
    fail("dm");
    expect(say).not.toHaveBeenCalled();
    leave.forEach((end) => end());
  });

  it("says it with no name while the conversations aren't read, and by name once they are", () => {
    reads.channels = undefined;
    const { say, fail, rerender, unmount, hearers } = listening();
    fail("general");
    expect(say.mock.calls[0]![0].line).toBe(MESSAGE_WORDS.notSent);
    reads.channels = CHANNELS;
    rerender();
    fail("general");
    expect(say.mock.calls[1]![0].line).toBe(
      MESSAGE_WORDS.notSentIn("#general"),
    );
    unmount();
    expect(hearers.size).toBe(0);
  });
});
