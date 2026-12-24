import { afterEach, describe, expect, it, vi } from "vitest";
import { Platform } from "react-native";

const digestStringAsync = vi.hoisted(() =>
  vi.fn(async (_alg: string, value: string) => `hashed:${value}`),
);
const randomUUID = vi.hoisted(() => vi.fn(() => "raw-nonce"));

vi.mock("expo-crypto", () => ({
  randomUUID,
  digestStringAsync,
  CryptoDigestAlgorithm: { SHA256: "SHA256" },
}));

import {
  setAppleAuthLoaderForTests,
  signInWithNativeApple,
} from "./apple-auth";

describe("native Apple auth", () => {
  afterEach(() => {
    setAppleAuthLoaderForTests(null);
    vi.unstubAllGlobals();
  });

  it("is unavailable off iOS without loading the package", async () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("android");
    const loader = vi.fn(() => {
      throw new Error("should not load");
    });
    setAppleAuthLoaderForTests(loader);
    await expect(signInWithNativeApple({ auth: {} } as never)).resolves.toBe(
      "unavailable",
    );
    expect(loader).not.toHaveBeenCalled();
  });

  it("signs in with the identity token and raw nonce", async () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
    const signInAsync = vi.fn(async () => ({
      identityToken: "jwt-token",
      email: "n@privaterelay.appleid.com",
      fullName: { givenName: "Ada", familyName: "Lovelace" },
    }));
    setAppleAuthLoaderForTests(() => ({
      isAvailableAsync: async () => true,
      signInAsync,
      AppleAuthenticationScope: { FULL_NAME: "FULL_NAME", EMAIL: "EMAIL" },
    }));
    const signInWithIdToken = vi.fn(async () => ({ error: null }));
    const updateUser = vi.fn(async () => ({ error: null }));

    await expect(
      signInWithNativeApple({
        auth: { signInWithIdToken, updateUser },
      } as never),
    ).resolves.toBe("completed");
    expect(signInAsync).toHaveBeenCalledWith({
      requestedScopes: ["FULL_NAME", "EMAIL"],
      nonce: "hashed:raw-nonce",
    });
    expect(signInWithIdToken).toHaveBeenCalledWith({
      provider: "apple",
      token: "jwt-token",
      nonce: "raw-nonce",
    });
    expect(updateUser).toHaveBeenCalledWith({
      data: {
        full_name: "Ada Lovelace",
        given_name: "Ada",
        family_name: "Lovelace",
      },
    });
  });

  it("treats an Apple cancel as cancelled, not a failure", async () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
    setAppleAuthLoaderForTests(() => ({
      isAvailableAsync: async () => true,
      signInAsync: async () => {
        const error = Object.assign(new Error("canceled"), {
          code: "ERR_REQUEST_CANCELED",
        });
        throw error;
      },
      AppleAuthenticationScope: { FULL_NAME: "FULL_NAME", EMAIL: "EMAIL" },
    }));

    await expect(
      signInWithNativeApple({
        auth: { signInWithIdToken: vi.fn() },
      } as never),
    ).resolves.toBe("cancelled");
  });

  it("falls through when Apple returns no identity token", async () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
    const signInWithIdToken = vi.fn();
    setAppleAuthLoaderForTests(() => ({
      isAvailableAsync: async () => true,
      signInAsync: async () => ({
        identityToken: null,
        email: null,
        fullName: null,
      }),
      AppleAuthenticationScope: { FULL_NAME: "FULL_NAME", EMAIL: "EMAIL" },
    }));

    await expect(
      signInWithNativeApple({ auth: { signInWithIdToken } } as never),
    ).resolves.toBe("unavailable");
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });

  it("still completes if storing the Apple display name fails", async () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
    setAppleAuthLoaderForTests(() => ({
      isAvailableAsync: async () => true,
      signInAsync: async () => ({
        identityToken: "jwt-token",
        email: null,
        fullName: { givenName: "Ada", familyName: "Lovelace" },
      }),
      AppleAuthenticationScope: { FULL_NAME: "FULL_NAME", EMAIL: "EMAIL" },
    }));
    const signInWithIdToken = vi.fn(async () => ({ error: null }));
    const updateUser = vi.fn(async () => {
      throw new Error("network down");
    });

    await expect(
      signInWithNativeApple({
        auth: { signInWithIdToken, updateUser },
      } as never),
    ).resolves.toBe("completed");
    expect(signInWithIdToken).toHaveBeenCalled();
  });

  it("falls back to the browser when the Apple provider is not set up for this build", async () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
    setAppleAuthLoaderForTests(() => ({
      isAvailableAsync: async () => true,
      signInAsync: async () => ({
        identityToken: "jwt-token",
        email: null,
        fullName: null,
      }),
      AppleAuthenticationScope: { FULL_NAME: "FULL_NAME", EMAIL: "EMAIL" },
    }));
    const refusal = {
      message: "Unacceptable audience in id_token: [live.frapp.mobile.staging]",
    };
    const signInWithIdToken = vi.fn(async () => ({ error: refusal }));
    const onProviderRejected = vi.fn();

    await expect(
      signInWithNativeApple(
        { auth: { signInWithIdToken } } as never,
        onProviderRejected,
      ),
    ).resolves.toBe("unavailable");
    expect(onProviderRejected).toHaveBeenCalledWith(refusal);
  });

  it("rethrows any other Supabase refusal", async () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
    setAppleAuthLoaderForTests(() => ({
      isAvailableAsync: async () => true,
      signInAsync: async () => ({
        identityToken: "jwt-token",
        email: null,
        fullName: null,
      }),
      AppleAuthenticationScope: { FULL_NAME: "FULL_NAME", EMAIL: "EMAIL" },
    }));
    // A nonce refusal is a bug in the app's own nonce pairing, not setup.
    const refusal = { message: "Nonces mismatch" };
    const onProviderRejected = vi.fn();

    await expect(
      signInWithNativeApple(
        {
          auth: { signInWithIdToken: vi.fn(async () => ({ error: refusal })) },
        } as never,
        onProviderRejected,
      ),
    ).rejects.toBe(refusal);
    expect(onProviderRejected).not.toHaveBeenCalled();
  });

  const appleRejecting = (code: string) => ({
    isAvailableAsync: async () => true,
    signInAsync: async () => {
      throw Object.assign(new Error("native"), { code });
    },
    AppleAuthenticationScope: { FULL_NAME: "FULL_NAME", EMAIL: "EMAIL" },
  });

  it.each([
    "ERR_REQUEST_UNKNOWN",
    "ERR_REQUEST_FAILED",
    "ERR_REQUEST_NOT_HANDLED",
    "ERR_INVALID_RESPONSE",
    "ERR_REQUEST_NOT_INTERACTIVE",
  ])(
    "falls back to the browser, and says so, when the sheet gives out with %s",
    async (code) => {
      vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
      vi.spyOn(console, "warn").mockImplementation(() => {});
      setAppleAuthLoaderForTests(() => appleRejecting(code));
      const signInWithIdToken = vi.fn();
      const onProviderRejected = vi.fn();
      const onSheetFailed = vi.fn();

      await expect(
        signInWithNativeApple(
          { auth: { signInWithIdToken } } as never,
          onProviderRejected,
          onSheetFailed,
        ),
      ).resolves.toBe("unavailable");
      expect(onSheetFailed).toHaveBeenCalledTimes(1);
      expect(onSheetFailed).toHaveBeenCalledWith(
        expect.objectContaining({ code }),
      );
      expect(onProviderRejected).not.toHaveBeenCalled();
      expect(signInWithIdToken).not.toHaveBeenCalled();
    },
  );

  it("stays silent when the member cancels the sheet", async () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
    setAppleAuthLoaderForTests(() => appleRejecting("ERR_REQUEST_CANCELED"));
    const onSheetFailed = vi.fn();

    await expect(
      signInWithNativeApple({ auth: {} } as never, undefined, onSheetFailed),
    ).resolves.toBe("cancelled");
    expect(onSheetFailed).not.toHaveBeenCalled();
  });

  it("still throws a sheet error it does not know", async () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
    setAppleAuthLoaderForTests(() => appleRejecting("ERR_INVALID_SCOPE"));
    const onSheetFailed = vi.fn();

    await expect(
      signInWithNativeApple({ auth: {} } as never, undefined, onSheetFailed),
    ).rejects.toMatchObject({ code: "ERR_INVALID_SCOPE" });
    expect(onSheetFailed).not.toHaveBeenCalled();
  });

  it("does not take a Supabase refusal for a sheet failure", async () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
    setAppleAuthLoaderForTests(() => ({
      isAvailableAsync: async () => true,
      signInAsync: async () => ({
        identityToken: "jwt-token",
        email: null,
        fullName: null,
      }),
      AppleAuthenticationScope: { FULL_NAME: "FULL_NAME", EMAIL: "EMAIL" },
    }));
    // Even one that carries a sheet code: only `signInAsync`'s throw counts.
    const refusal = { message: "Database error", code: "ERR_REQUEST_UNKNOWN" };
    const onSheetFailed = vi.fn();

    await expect(
      signInWithNativeApple(
        {
          auth: { signInWithIdToken: vi.fn(async () => ({ error: refusal })) },
        } as never,
        undefined,
        onSheetFailed,
      ),
    ).rejects.toBe(refusal);
    expect(onSheetFailed).not.toHaveBeenCalled();
  });
});
