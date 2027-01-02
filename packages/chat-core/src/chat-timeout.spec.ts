import { describe, expect, it } from "vitest";
import { CHAT_TIMED_OUT_REFUSAL } from "@repo/validation";
import { QueryClient } from "@tanstack/react-query";
import { vi } from "vitest";
import {
  classifyChatError,
  definitiveRefusalMessage,
  refreshHoldIfRefused,
} from "./chat-client";
import {
  canTimeOutSender,
  runningTimeoutLine,
  timeLeftWords,
  timeOutOfferedIn,
} from "./chat-timeout";

// Every fixture is a wall-clock time in the zone the tests run in, the zone
// the labels format in, so the expectations hold in any time zone.
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 10, day, hour, minute).toISOString(); // November
const NOW = new Date(at(25, 12)); // Wednesday 12:00 PM
const THREE_FORTY = at(25, 15, 40);

describe("timeLeftWords", () => {
  const plus = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
  const MIN = 60_000;

  it("says whole minutes under an hour, then hours and days rounded up", () => {
    expect(timeLeftWords(THREE_FORTY, NOW)).toBe("4 hours left");
    expect(timeLeftWords(plus(41 * MIN + 40_000), NOW)).toBe("42 minutes left");
    expect(timeLeftWords(plus(MIN), NOW)).toBe("1 minute left");
    expect(timeLeftWords(plus(59 * MIN + 30_000), NOW)).toBe("1 hour left");
    expect(timeLeftWords(plus(23 * 60 * MIN + MIN), NOW)).toBe("1 day left");
    expect(timeLeftWords(plus(6 * 24 * 60 * MIN + MIN), NOW)).toBe(
      "7 days left",
    );
  });

  it.each([
    [5, "5 minutes left"],
    [60, "1 hour left"],
    [24 * 60, "1 day left"],
    [7 * 24 * 60, "7 days left"],
  ])(
    "says what was picked as it starts, on a clock up to half a minute behind (%i minutes)",
    (picked, words) => {
      for (const behind of [0, 1000, 29_000]) {
        expect(timeLeftWords(plus(picked * MIN + behind), NOW)).toBe(words);
      }
    },
  );

  it("says less than a minute at the end, and nothing once it is over", () => {
    expect(timeLeftWords(plus(59_000), NOW)).toBe("Less than a minute left");
    expect(timeLeftWords(plus(0), NOW)).toBeNull();
    expect(timeLeftWords(plus(-MIN), NOW)).toBeNull();
  });
});

describe("Time out on a message", () => {
  const message = {
    sender_id: "user-2",
    _status: "confirmed" as const,
    is_deleted: false,
    kind: "text" as const,
  };

  it("is offered in a channel to a moderator, never in a DM", () => {
    expect(timeOutOfferedIn(true, { type: "PUBLIC" })).toBe(true);
    expect(timeOutOfferedIn(false, { type: "PUBLIC" })).toBe(false);
    expect(timeOutOfferedIn(true, { type: "DM" })).toBe(false);
    expect(timeOutOfferedIn(true, null)).toBe(false);
  });

  it("is on someone else's message, never your own", () => {
    expect(canTimeOutSender(message, "user-1", true)).toBe(true);
    expect(canTimeOutSender(message, "user-2", true)).toBe(false);
    expect(canTimeOutSender(message, "user-1", false)).toBe(false);
  });

  it("never on an imported row with no sender, or a pending one", () => {
    expect(
      canTimeOutSender({ ...message, sender_id: null }, "user-1", true),
    ).toBe(false);
    expect(
      canTimeOutSender({ ...message, _status: "pending" }, "user-1", true),
    ).toBe(false);
  });
});

describe("runningTimeoutLine", () => {
  it("says how long is left, or nothing once it has passed", () => {
    expect(runningTimeoutLine(at(25, 12, 42), NOW)).toBe(
      "Timed out, 42 minutes left",
    );
    expect(runningTimeoutLine(at(25, 11), NOW)).toBeNull();
    expect(runningTimeoutLine(null, NOW)).toBeNull();
  });
});

describe("a refused send", () => {
  const body = {
    statusCode: 403,
    code: "chat.timed_out",
    message: "whatever the server says",
  };

  it("fails terminally with the timeout sentence", () => {
    expect(classifyChatError(body)).toEqual({
      terminal: true,
      status: 403,
      message: CHAT_TIMED_OUT_REFUSAL,
      busy: false,
      final: false,
    });
  });

  it("re-reads the member's own timeout only for a timeout refusal", () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    refreshHoldIfRefused(queryClient, { statusCode: 403 });
    expect(invalidate).not.toHaveBeenCalled();
    refreshHoldIfRefused(queryClient, body);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["chat-timeout"] });
  });
});

describe("a send refused by a stop on writing to other chapters", () => {
  const body = {
    statusCode: 403,
    code: "chat.shared_stopped",
    message: "whatever the server says",
  };

  it("fails for good, since a resend fails until the stop ends", () => {
    expect(classifyChatError(body)).toEqual({
      terminal: true,
      status: 403,
      message: "You can't write to other chapters right now.",
      busy: false,
      final: true,
    });
    // A photo refused before the send reads the same.
    expect(definitiveRefusalMessage(body)).toBe(
      "You can't write to other chapters right now.",
    );
  });

  it.each([
    ["chat.shared_closed", "You can't write here now."],
    ["chat.shared_wait", "You can send 3 messages before a reply."],
    ["chat.shared_text_only", "Only text goes through before a reply."],
  ])("%s says why, and can be sent again later", (code, message) => {
    const refused = { ...body, code };
    expect(classifyChatError(refused)).toEqual({
      terminal: true,
      status: 403,
      message,
      busy: false,
      final: false,
    });
    const queryClient = new QueryClient();
    queryClient.setQueryData(["channels", "shared"], { councils: [] });
    refreshHoldIfRefused(queryClient, refused);
    expect(
      queryClient.getQueryState(["channels", "shared"])?.isInvalidated,
    ).toBe(true);
  });

  it("re-reads the conversations the stop comes with, and nothing else", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["channels", "shared"], { councils: [] });
    queryClient.setQueryData(["channels"], []);
    queryClient.setQueryData(["chat-timeout"], {});
    refreshHoldIfRefused(queryClient, body);
    const stale = (key: string[]) =>
      queryClient.getQueryState(key)?.isInvalidated;
    expect(stale(["channels", "shared"])).toBe(true);
    expect(stale(["channels"])).toBe(false);
    expect(stale(["chat-timeout"])).toBe(false);
  });
});
