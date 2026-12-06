import { describe, expect, it, vi } from "vitest";
import {
  subscribeUploadsInFlight,
  trackUpload,
  uploadsInFlight,
} from "./uploads-in-flight";

describe("uploads in flight", () => {
  it("counts an upload until it settles, whether it lands or fails", async () => {
    const heard = vi.fn();
    const stop = subscribeUploadsInFlight(heard);
    let land!: (value: string) => void;
    const landing = trackUpload(
      () => new Promise<string>((resolve) => (land = resolve)),
    );
    const failing = trackUpload(() => Promise.reject(new Error("offline")));
    expect(uploadsInFlight()).toBe(2);

    await expect(failing).rejects.toThrow("offline");
    expect(uploadsInFlight()).toBe(1);
    land("done");
    await expect(landing).resolves.toBe("done");
    expect(uploadsInFlight()).toBe(0);
    expect(heard).toHaveBeenCalledTimes(4);

    stop();
    await trackUpload(async () => undefined);
    expect(heard).toHaveBeenCalledTimes(4);
  });
});
