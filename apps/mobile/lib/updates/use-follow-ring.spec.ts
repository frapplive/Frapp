/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  updates: {
    isEnabled: true,
    isEmergencyLaunch: false,
    channel: "production",
    setUpdateRequestHeadersOverride: vi.fn(),
    checkForUpdateAsync: vi.fn(async () => ({
      isAvailable: true,
      isRollBackToEmbedded: false,
    })),
    fetchUpdateAsync: vi.fn(async () => ({ isNew: true })),
    reloadAsync: vi.fn(),
  },
  status: "authenticated",
  ring: undefined as "beta" | "stable" | undefined,
  asked: vi.fn(),
  online: true,
  captureException: vi.fn(),
}));

vi.mock("expo-updates", () => state.updates);
vi.mock("@sentry/react-native", () => ({
  captureException: state.captureException,
}));
vi.mock("@tanstack/react-query", () => ({
  onlineManager: { isOnline: () => state.online },
}));
vi.mock("@repo/hooks", () => ({
  useMyReleaseRing: (options: { enabled: boolean }) => {
    state.asked(options);
    return { data: state.ring };
  },
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ status: state.status }),
}));
vi.mock("@/lib/launch/launch-look", () => ({
  LAUNCH_BACKGROUND: "#000000",
  reloadScreenEmblem: () => null,
}));

const { useFollowRing } = await import("./use-follow-ring");

beforeEach(() => {
  vi.clearAllMocks();
  state.updates.isEnabled = true;
  state.updates.channel = "production";
  state.status = "authenticated";
  state.ring = undefined;
  state.online = true;
});

describe("useFollowRing", () => {
  it("asks for beta's updates and downloads them, and never restarts the app", async () => {
    state.ring = "beta";
    renderHook(() => useFollowRing());
    await vi.waitFor(() =>
      expect(state.updates.fetchUpdateAsync).toHaveBeenCalledTimes(1),
    );
    expect(state.updates.setUpdateRequestHeadersOverride).toHaveBeenCalledWith({
      "expo-channel-name": "beta",
    });
    expect(state.updates.reloadAsync).not.toHaveBeenCalled();
  });

  it("clears the choice for stable, so the store build's own channel is asked", async () => {
    state.updates.channel = "beta";
    state.ring = "stable";
    renderHook(() => useFollowRing());
    await vi.waitFor(() =>
      expect(
        state.updates.setUpdateRequestHeadersOverride,
      ).toHaveBeenCalledWith(null),
    );
  });

  it("follows a ring that changes while the app is open", async () => {
    state.ring = "stable";
    const { rerender } = renderHook(() => useFollowRing());
    state.ring = "beta";
    rerender();
    await vi.waitFor(() =>
      expect(state.updates.fetchUpdateAsync).toHaveBeenCalledTimes(1),
    );
  });

  it("changes nothing while the ring is unknown, signed out, or updates are off", async () => {
    renderHook(() => useFollowRing());
    state.status = "unauthenticated";
    renderHook(() => useFollowRing());
    expect(state.asked).toHaveBeenLastCalledWith({ enabled: false });
    state.updates.isEnabled = false;
    state.ring = "beta";
    renderHook(() => useFollowRing());
    await Promise.resolve();
    expect(
      state.updates.setUpdateRequestHeadersOverride,
    ).not.toHaveBeenCalled();
  });

  it("reports a failed move, but not one the phone was offline for", async () => {
    state.updates.checkForUpdateAsync.mockRejectedValue(new Error("down"));
    state.ring = "beta";
    renderHook(() => useFollowRing());
    await vi.waitFor(() =>
      expect(state.captureException).toHaveBeenCalledWith(expect.any(Error), {
        level: "warning",
        fingerprint: ["expo-updates", "ring"],
        tags: { "expo.updates.step": "ring" },
      }),
    );
    state.captureException.mockClear();
    state.updates.setUpdateRequestHeadersOverride.mockClear();
    state.online = false;
    renderHook(() => useFollowRing());
    await vi.waitFor(() =>
      expect(
        state.updates.setUpdateRequestHeadersOverride,
      ).toHaveBeenCalledTimes(2),
    );
    expect(state.captureException).not.toHaveBeenCalled();
  });
});
