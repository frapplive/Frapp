import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => ({
  read: vi.fn(async (): Promise<unknown> => null),
}));
vi.mock("./supabase", () => ({
  getSupabaseClient: () => ({}),
  readPersistedSession: saved.read,
}));
const deleteItemAsync = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./secure-store", () => ({ deleteItemAsync }));

/** The module as a launch starts it: nobody known to be signed in or out. */
async function launch() {
  vi.resetModules();
  return import("./auth-token");
}

describe("auth-token", () => {
  beforeEach(() => {
    saved.read.mockReset().mockResolvedValue({ access_token: "saved" });
  });

  it("answers with the saved session's token until the provider knows", async () => {
    const { readAuthToken, setAuthToken } = await launch();
    await expect(readAuthToken()).resolves.toBe("saved");
    setAuthToken("current");
    await expect(readAuthToken()).resolves.toBe("current");
  });

  it("never answers with the saved token after a sign-out", async () => {
    const { readAuthToken, setAuthToken } = await launch();
    setAuthToken(null);
    await expect(readAuthToken()).resolves.toBeNull();
  });

  it("answers with the provider's token when it lands during the read", async () => {
    const { readAuthToken, setAuthToken } = await launch();
    const reading = readAuthToken();
    setAuthToken("next member");
    await expect(reading).resolves.toBe("next member");
  });

  it("tells every listener, one that leaves as it is told included", async () => {
    const { setAuthToken, subscribeToAuthToken } = await launch();
    const second = vi.fn();
    const leave = subscribeToAuthToken(() => leave());
    subscribeToAuthToken(second);
    setAuthToken("a");
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("doesn't fail the launch when the old copy can't be deleted", async () => {
    const { deleteOldTokenCopy } = await launch();
    deleteItemAsync.mockRejectedValueOnce(new Error("locked"));
    await expect(deleteOldTokenCopy()).resolves.toBeUndefined();
  });
});
