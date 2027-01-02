import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({ auth: { signOut } }),
}));
vi.mock("@/lib/observability/reset", () => ({
  resetObservabilityOnLogout: vi.fn(),
}));

describe("signingOutHere (#4440)", () => {
  beforeEach(() => {
    vi.resetModules();
    signOut.mockReset().mockResolvedValue({ error: null });
  });

  it("is false until this tab signs out, then true for the window", async () => {
    const { signOutCurrentSession, signingOutHere } = await import("./session");
    expect(signingOutHere()).toBe(false);

    // Latched before the server-side revoke, while the call is in flight.
    let seenDuring: boolean | null = null;
    signOut.mockImplementation(async () => {
      seenDuring = signingOutHere();
      return { error: null };
    });
    const start = Date.now();
    await signOutCurrentSession();
    expect(seenDuring).toBe(true);
    // This browser alone: never the member's phone or their connected Claude.
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(signingOutHere(start + 29_000)).toBe(true);
    expect(signingOutHere(start + 31_000)).toBe(false);
  });
});

describe("sign-out and the shell cache (#5049)", () => {
  beforeEach(() => {
    vi.resetModules();
    signOut.mockReset().mockResolvedValue({ error: null });
    localStorage.clear();
  });

  it("clears every row before signing out, and keeps none written during it", async () => {
    const { signOutCurrentSession } = await import("./session");
    const { writeShellRow } = await import("@/lib/shell-cache/shell-cache");
    const scope = { authUserId: "auth-a", chapterId: "chapter-1" };
    writeShellRow(scope, "roster", [{ user_id: "u-1" }]);
    signOut.mockImplementation(async () => {
      // A read that answers during the sign-out round trip.
      writeShellRow(scope, "roster", [{ user_id: "u-1" }]);
      return { error: null };
    });
    await signOutCurrentSession();
    expect(
      Object.keys(localStorage).filter((k) => k.startsWith("frapp.shell.v1|")),
    ).toEqual([]);
  });

  it("reopens the store and the recorder when the sign-out throws and the member stays", async () => {
    const { signOutCurrentSession } = await import("./session");
    const { setRecorder } =
      await import("@repo/observability/identified-posthog");
    const recorder = { signOut: vi.fn(), stayed: vi.fn() };
    setRecorder(recorder as never);
    const { shellCacheClosed } =
      await import("@/lib/shell-cache/shell-cache-clear");
    signOut.mockRejectedValue(new Error("lock not acquired"));
    await expect(signOutCurrentSession()).rejects.toThrow("lock not acquired");
    expect(shellCacheClosed()).toBe(false);
    expect(recorder.stayed).toHaveBeenCalledTimes(1);
  });
});

describe("sign-out and the files still going up (#9543)", () => {
  beforeEach(() => {
    vi.resetModules();
    signOut.mockReset().mockResolvedValue({ error: null });
  });

  it("stops them once it is done, and keeps them for a member who stays", async () => {
    const { signOutCurrentSession } = await import("./session");
    const { stagedFiles } = await import("@/lib/chat/staged-files");
    stagedFiles.stage("c1", [
      {
        filename: "a.pdf",
        contentType: "application/pdf",
        byteSize: 1,
        previewUrl: null,
        upload: () => new Promise(() => undefined),
      },
    ]);
    signOut.mockRejectedValueOnce(new Error("lock not acquired"));
    await expect(signOutCurrentSession()).rejects.toThrow("lock not acquired");
    expect(stagedFiles.rowsIn("c1")).toHaveLength(1);
    await signOutCurrentSession();
    expect(stagedFiles.rowsIn("c1")).toHaveLength(0);
  });
});

describe("sign-out and the new Frapp preview cookie (#6443, #8023)", () => {
  beforeEach(() => {
    vi.resetModules();
    signOut.mockReset().mockResolvedValue({ error: null });
    document.cookie = "frapp_new=1; path=/";
  });
  afterEach(() => {
    document.cookie = "frapp_new=; path=/; max-age=0";
  });

  // The new look is the default (#8023): the next account on this browser
  // opens in it without a reload, and the new tree's gate sends one on the
  // previous look back once its own answer is read.
  it("keeps the cookie, so the next account opens in the new look", async () => {
    const { signOutCurrentSession } = await import("./session");
    await signOutCurrentSession();
    expect(document.cookie).toContain("frapp_new=1");
  });

  it("keeps it when the sign-out throws and the member stays", async () => {
    const { signOutCurrentSession } = await import("./session");
    signOut.mockRejectedValue(new Error("lock not acquired"));
    await expect(signOutCurrentSession()).rejects.toThrow("lock not acquired");
    expect(document.cookie).toContain("frapp_new=1");
  });
});
