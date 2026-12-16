import { describe, expect, it } from "vitest";
import { dropMessageStack } from "./message-title";

const MESSAGE = "Screen stalled on loading: chat/channel";
const frames = [{ function: "gate.onStall", in_app: true }];

/** The shape `captureMessage` builds with `attachStacktrace` on. */
function messageEvent() {
  return {
    message: MESSAGE,
    level: "error",
    fingerprint: ["screen-stall", "chat/channel"],
    tags: { stall: "yes", "stall.screen": "chat/channel" },
    exception: {
      values: [
        {
          value: MESSAGE,
          stacktrace: { frames },
          mechanism: { type: "generic", handled: true, synthetic: true },
        },
      ],
    },
  };
}

describe("dropMessageStack", () => {
  it("removes the synthetic stack from a message event", () => {
    const out = dropMessageStack(messageEvent());
    expect(out).not.toHaveProperty("exception");
    expect(out.message).toBe(MESSAGE);
    expect(out.fingerprint).toEqual(["screen-stall", "chat/channel"]);
    expect(out.tags).toEqual(messageEvent().tags);
  });

  it("leaves a real error alone", () => {
    const event = {
      exception: {
        values: [
          {
            type: "TypeError",
            value: "x is undefined",
            stacktrace: { frames },
          },
        ],
      },
    };
    expect(dropMessageStack(event)).toBe(event);
  });

  it("leaves a thrown string alone (the SDK types it Error)", () => {
    const event = {
      message: "boom",
      exception: {
        values: [
          {
            type: "Error",
            value: "boom",
            stacktrace: { frames },
            mechanism: { type: "generic", synthetic: true },
          },
        ],
      },
    };
    expect(dropMessageStack(event)).toBe(event);
  });

  it("leaves an exception that is not the message's own alone", () => {
    const differs = messageEvent();
    differs.exception.values[0]!.value = "something else";
    expect(dropMessageStack(differs)).toBe(differs);

    const notSynthetic = messageEvent();
    notSynthetic.exception.values[0]!.mechanism.synthetic = false;
    expect(dropMessageStack(notSynthetic)).toBe(notSynthetic);

    const two = messageEvent();
    two.exception.values.push({ ...two.exception.values[0]! });
    expect(dropMessageStack(two)).toBe(two);
  });

  it("passes through an event with no message or a null event", () => {
    const event = { level: "error" };
    expect(dropMessageStack(event)).toBe(event);
    expect(dropMessageStack(null)).toBeNull();
  });
});
