import * as SecureStore from "expo-secure-store";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({
  data: undefined as { shape: string } | undefined,
  /** Settings saves in flight. */
  saving: 0,
}));
const reload = vi.hoisted(() => vi.fn());
vi.mock("react-native", () => ({ DevSettings: { reload } }));
vi.mock("@tanstack/react-query", () => ({
  useIsMutating: (filter: { mutationKey: readonly string[] }) =>
    filter.mutationKey.join("/") === "settings/update-user-settings"
      ? settings.saving
      : 0,
}));
vi.mock("@repo/hooks", () => ({
  updateUserSettingsMutationKey: ["settings", "update-user-settings"],
  useUserSettings: () => ({ data: settings.data }),
}));

import { readShape } from "@repo/theme/phone-density";
import { chooseShape, useShapeFollow } from "./shape";

// Corners and spacing, a member's own setting (#6720).
const store = SecureStore as unknown as Record<string, unknown>;
const keeps = (value: string | null) => {
  store.getItem = vi.fn(() => value);
};

describe("the phone's copy of the member's set", () => {
  beforeEach(() => {
    vi.mocked(SecureStore.setItemAsync).mockClear();
    reload.mockReset();
    settings.data = undefined;
    settings.saving = 0;
  });
  afterEach(() => {
    delete store.getItem;
  });

  it("is Soft when nothing is kept, or the keychain can't be read", () => {
    // The shared mock has no synchronous read, like the web build.
    expect(readShape()).toBe("soft");
  });

  it("reads a kept set back, and what the preview's switch kept as Soft", () => {
    keeps("crisp");
    expect(readShape()).toBe("crisp");
    keeps('{"set":"tightest","roundControls":false}');
    expect(readShape()).toBe("soft");
  });

  describe("a pick made here", () => {
    it("is saved to the account, then kept, then the app starts again", async () => {
      const order: string[] = [];
      const save = vi.fn(async () => void order.push("account"));
      vi.mocked(SecureStore.setItemAsync).mockImplementationOnce(async () => {
        order.push("keychain");
      });
      reload.mockImplementation(() => void order.push("restart"));

      await expect(chooseShape("balanced", save)).resolves.toBe("restarting");

      expect(save).toHaveBeenCalledWith("balanced");
      expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
        "frapp_shape",
        "balanced",
      );
      expect(order).toEqual(["account", "keychain", "restart"]);
    });

    it("changes nothing when the account didn't take it", async () => {
      const save = vi.fn(async () => {
        throw new Error("offline");
      });
      await expect(chooseShape("crisp", save)).rejects.toThrow("offline");
      expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    });

    it("says it is saved when the app couldn't start itself again", async () => {
      reload.mockImplementation(() => {
        throw new Error("no reload");
      });
      await expect(chooseShape("crisp", async () => undefined)).resolves.toBe(
        "saved",
      );
    });

    it("doesn't restart into the old set when the keychain refuses the copy", async () => {
      vi.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(
        new Error("locked"),
      );
      await expect(chooseShape("crisp", async () => undefined)).resolves.toBe(
        "saved",
      );
      expect(reload).not.toHaveBeenCalled();
    });
  });

  describe("a pick made on another device", () => {
    let tree: ReactTestRenderer | undefined;
    function Follow() {
      useShapeFollow();
      return null;
    }
    const draw = async () => {
      await act(async () => {
        tree = create(createElement(Follow));
      });
    };
    afterEach(() => {
      act(() => tree?.unmount());
      tree = undefined;
    });

    it("updates the keychain and does not restart", async () => {
      keeps("soft");
      settings.data = { shape: "crisp" };
      await draw();
      expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
        "frapp_shape",
        "crisp",
      );
      expect(reload).not.toHaveBeenCalled();
    });

    it("writes nothing while the settings read hasn't answered, or agrees", async () => {
      keeps("balanced");
      await draw();
      expect(SecureStore.setItemAsync).not.toHaveBeenCalled();

      settings.data = { shape: "balanced" };
      await act(async () => tree!.update(createElement(Follow)));
      expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    });

    it("waits out a save in flight, whose value the account hasn't taken yet", async () => {
      keeps("soft");
      // A pick's optimistic value, while its save is unanswered.
      settings.data = { shape: "crisp" };
      settings.saving = 1;
      await draw();
      expect(SecureStore.setItemAsync).not.toHaveBeenCalled();

      // The save failed and was taken back: still nothing to write.
      settings.data = { shape: "soft" };
      settings.saving = 0;
      await act(async () => tree!.update(createElement(Follow)));
      expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    });

    it("keeps a set this build doesn't know as Soft", async () => {
      keeps("crisp");
      settings.data = { shape: "sharp" };
      await draw();
      expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
        "frapp_shape",
        "soft",
      );
    });

    it("goes back to Soft when the account says so", async () => {
      keeps("crisp");
      settings.data = { shape: "soft" };
      await draw();
      expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
        "frapp_shape",
        "soft",
      );
    });
  });
});
