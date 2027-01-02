import { describe, expect, it, vi } from "vitest";
import { stagedFor } from "./staged";

const LINK = "https://example.com/a";

describe("something on its way to the conversation picked (#6524, #8555)", () => {
  it("is handed over once, as that conversation's box opens", () => {
    const { stage, receive } = stagedFor<string>();
    stage("c1", LINK);
    const box = vi.fn();
    receive("c1", box)();
    receive("c1", box)();
    expect(box).toHaveBeenCalledExactlyOnceWith(LINK);
  });

  it("goes straight into a box that is already open", () => {
    const { stage, receive } = stagedFor<string>();
    const box = vi.fn();
    const close = receive("c1", box);
    stage("c1", LINK);
    expect(box).toHaveBeenCalledExactlyOnceWith(LINK);
    close();
    // Taken already, so opening it again finds nothing.
    receive("c1", box)();
    expect(box).toHaveBeenCalledTimes(1);
  });

  it("is dropped when another conversation opens first, so it never turns up later", () => {
    const { stage, receive } = stagedFor<string>();
    stage("c1", LINK);
    const box = vi.fn();
    receive("c2", box)();
    receive("c1", box)();
    expect(box).not.toHaveBeenCalled();
  });

  it("keeps waiting for the one picked while another stays open", () => {
    const { stage, receive } = stagedFor<string>();
    const other = vi.fn();
    receive("c2", other);
    stage("c1", LINK);
    const box = vi.fn();
    receive("c1", box)();
    expect(box).toHaveBeenCalledExactlyOnceWith(LINK);
    expect(other).not.toHaveBeenCalled();
  });

  it("keeps only the last one picked", () => {
    const { stage, receive } = stagedFor<string>();
    stage("c1", "first");
    stage("c2", LINK);
    const box = vi.fn();
    receive("c2", box)();
    receive("c1", box)();
    expect(box).toHaveBeenCalledExactlyOnceWith(LINK);
  });
});
