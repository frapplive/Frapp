import { afterEach, describe, expect, it, vi } from "vitest";
import { createFrappClient } from "./client";
import { noteApiRequest, setApiReadListener } from "./read-counter";

describe("the API read count (#7604)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("counts each read that goes out, never a write", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    const heard = vi.fn();
    const off = setApiReadListener(heard);
    const client = createFrappClient({ baseUrl: "http://api.test" });
    await client.GET("/health");
    await client.GET("/health");
    expect(heard).toHaveBeenCalledTimes(2);
    noteApiRequest("POST");
    noteApiRequest("HEAD");
    expect(heard).toHaveBeenCalledTimes(3);
    off();
    await client.GET("/health");
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it("taking off an old listener leaves a later one in place", () => {
    const first = vi.fn();
    const second = vi.fn();
    const offFirst = setApiReadListener(first);
    const offSecond = setApiReadListener(second);
    offFirst();
    noteApiRequest("GET");
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    offSecond();
  });
});
