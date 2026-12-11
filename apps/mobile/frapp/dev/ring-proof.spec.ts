import { describe, expect, it, vi } from "vitest";
import {
  RING_PROOF_CHANNEL,
  STAGING_APPLICATION_ID,
  ringProofAllowed,
  ringProofText,
  switchRingChannel,
} from "./ring-proof";

describe("ringProofAllowed", () => {
  const id = "11111111-2222-3333-4444-555555555555";

  it("lets only the named account in a staging bundle through", () => {
    expect(
      ringProofAllowed({
        userId: id,
        proofUserId: ` ${id} `,
        applicationId: STAGING_APPLICATION_ID,
      }),
    ).toBe(true);
  });

  it("is closed for anyone else, for no id, and outside Frapp Staging", () => {
    expect(
      ringProofAllowed({
        userId: "someone-else",
        proofUserId: id,
        applicationId: STAGING_APPLICATION_ID,
      }),
    ).toBe(false);
    for (const proofUserId of [undefined, null, "", "  "]) {
      expect(
        ringProofAllowed({ userId: id, proofUserId, applicationId: STAGING_APPLICATION_ID }),
      ).toBe(false);
      // An unset id never matches a signed-out (empty) user either.
      expect(
        ringProofAllowed({ userId: "", proofUserId, applicationId: STAGING_APPLICATION_ID }),
      ).toBe(false);
    }
    expect(
      ringProofAllowed({
        userId: id,
        proofUserId: id,
        applicationId: "live.frapp.mobile",
      }),
    ).toBe(false);
  });
});

describe("switchRingChannel", () => {
  const updates = () => ({
    setUpdateRequestHeadersOverride: vi.fn(),
    fetchUpdateAsync: vi.fn(async () => ({ isNew: true })),
    reloadAsync: vi.fn(async () => {}),
  });

  it("sets the channel header, fetches, then restarts", async () => {
    const u = updates();
    await switchRingChannel(RING_PROOF_CHANNEL, u);
    expect(u.setUpdateRequestHeadersOverride).toHaveBeenCalledWith({
      "expo-channel-name": "staging-beta",
    });
    expect(u.fetchUpdateAsync.mock.invocationCallOrder[0]).toBeGreaterThan(
      u.setUpdateRequestHeadersOverride.mock.invocationCallOrder[0]!,
    );
    expect(u.reloadAsync).toHaveBeenCalledOnce();
  });

  it("clears the override to go back, and restarts even with nothing new", async () => {
    const u = updates();
    u.fetchUpdateAsync.mockResolvedValueOnce({ isNew: false });
    await expect(switchRingChannel(null, u)).resolves.toMatch(/Nothing new/);
    expect(u.setUpdateRequestHeadersOverride).toHaveBeenCalledWith(null);
    expect(u.reloadAsync).toHaveBeenCalledOnce();
  });

  it("throws expo-updates' own error and does not restart", async () => {
    const u = updates();
    u.fetchUpdateAsync.mockRejectedValueOnce(new Error("ERR_UPDATES_FETCH"));
    await expect(switchRingChannel(RING_PROOF_CHANNEL, u)).rejects.toThrow(
      "ERR_UPDATES_FETCH",
    );
    expect(u.reloadAsync).not.toHaveBeenCalled();
  });
});

describe("ringProofText", () => {
  it("lists every fact, with none for the missing ones", () => {
    expect(
      ringProofText({
        ring: "beta",
        channel: "staging",
        updateId: "abc",
        runtimeVersion: "0.9.1-0123456789ab",
        isEmbeddedLaunch: false,
        createdAt: new Date("2026-12-11T00:00:00Z"),
      }),
    ).toBe(
      [
        "Ring: beta",
        "Channel: staging",
        "Update id: abc",
        "Launched from: update",
        "Published: 2026-12-11T00:00:00.000Z",
        "Runtime: 0.9.1-0123456789ab",
      ].join("\n"),
    );
    expect(
      ringProofText({
        ring: null,
        channel: null,
        updateId: null,
        runtimeVersion: null,
        isEmbeddedLaunch: true,
        createdAt: null,
      }),
    ).toMatch(/^Ring: none\nChannel: none/);
  });
});
