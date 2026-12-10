import { describe, expect, it, vi } from "vitest";
import type { OwnStatus } from "./member-status";
import { OWN_PROFILE_WORDS } from "./own-profile";
import { ownStatusControls } from "./own-status-controls";

/** `useUpdateUserSettings()`, its writes watched, `mutateAsync` as given. */
function updateWith(mutateAsync: (body: unknown) => Promise<unknown>) {
  return {
    mutate: vi.fn(),
    mutateAsync: vi.fn(mutateAsync),
    isPending: false,
  } as unknown as Parameters<typeof ownStatusControls>[0]["update"];
}

describe("ownStatusControls", () => {
  it("sets a status until it is changed, and says a failed one", () => {
    const update = updateWith(async () => ({}));
    const say = vi.fn();
    const own = { status: "online" } as OwnStatus;
    const controls = ownStatusControls({ own, update, say, lineFailure: "caller" });
    expect(controls.status).toBe("online");
    controls.setStatus("dnd");
    const [body, options] = vi.mocked(update.mutate).mock.calls[0]!;
    expect(body).toEqual({ status: "dnd", status_expires_at: null });
    (options as { onError: () => void }).onError();
    expect(say).toHaveBeenCalledWith(OWN_PROFILE_WORDS.statusFailed);
  });

  it("writes a line with its end, and clears both with null", async () => {
    const update = updateWith(async () => ({}));
    const controls = ownStatusControls({
      own: null,
      update,
      say: vi.fn(),
      lineFailure: "caller",
    });
    await controls.setLine("At the library", "2026-12-10T20:00:00Z");
    await controls.setLine(null, "2026-12-10T20:00:00Z");
    expect(vi.mocked(update.mutateAsync).mock.calls.map(([body]) => body)).toEqual([
      { custom_status: "At the library", custom_status_expires_at: "2026-12-10T20:00:00Z" },
      { custom_status: null, custom_status_expires_at: null },
    ]);
  });

  it("leaves a failed line to the caller, or says it here and still rejects", async () => {
    const failure = new Error("offline");
    for (const lineFailure of ["caller", "here"] as const) {
      const say = vi.fn();
      const controls = ownStatusControls({
        own: null,
        update: updateWith(async () => {
          throw failure;
        }),
        say,
        lineFailure,
      });
      await expect(controls.setLine("Away", null)).rejects.toBe(failure);
      expect(say).toHaveBeenCalledTimes(lineFailure === "here" ? 1 : 0);
    }
  });
});
