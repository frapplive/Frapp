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
  it("sets a status until it is changed, and says a failed one", async () => {
    // Trying again can't change a refusal, and can fix a dropped connection.
    const answers = [{ statusCode: 403 }, new TypeError("Failed to fetch")];
    const update = updateWith(async () => {
      const failed = answers.shift();
      if (failed) throw failed;
    });
    const say = vi.fn();
    const clear = vi.fn();
    const own = { status: "online" } as OwnStatus;
    const controls = ownStatusControls({ own, update, say, clear });
    expect(controls.status).toBe("online");
    controls.setStatus("dnd");
    await vi.waitFor(() => expect(say).toHaveBeenCalledOnce());
    expect(say.mock.calls[0]![2]).toBeUndefined();
    controls.setStatus("dnd");
    await vi.waitFor(() => expect(say).toHaveBeenCalledTimes(2));
    expect(say).toHaveBeenLastCalledWith(
      `${OWN_PROFILE_WORDS.statusFailed} No connection.`,
      "failed",
      expect.any(Function),
    );
    say.mock.lastCall![2]();
    expect(vi.mocked(update.mutateAsync).mock.calls).toEqual(
      Array(3).fill([{ status: "dnd", status_expires_at: null }]),
    );
  });

  it("takes a failed pick's toast down as a newer pick goes", () => {
    const order: string[] = [];
    const controls = ownStatusControls({
      own: null,
      update: updateWith(async () => void order.push("write")),
      say: vi.fn(),
      clear: () => void order.push("clear"),
    });
    controls.setStatus("idle");
    expect(order).toEqual(["clear", "write"]);
  });

  it("writes a line with its end, and clears both with null", async () => {
    const update = updateWith(async () => ({}));
    const controls = ownStatusControls({
      own: null,
      update,
      say: vi.fn(),
      clear: vi.fn(),
    });
    await controls.setLine("At the library", "2026-12-10T20:00:00Z");
    await controls.setLine(null, "2026-12-10T20:00:00Z");
    expect(
      vi.mocked(update.mutateAsync).mock.calls.map(([body]) => body),
    ).toEqual([
      {
        custom_status: "At the library",
        custom_status_expires_at: "2026-12-10T20:00:00Z",
      },
      { custom_status: null, custom_status_expires_at: null },
    ]);
  });

  it("leaves a failed line to whoever set it", async () => {
    const failure = new Error("offline");
    const say = vi.fn();
    const controls = ownStatusControls({
      own: null,
      update: updateWith(async () => {
        throw failure;
      }),
      say,
      clear: vi.fn(),
    });
    await expect(controls.setLine("Away", null)).rejects.toBe(failure);
    expect(say).not.toHaveBeenCalled();
  });
});
