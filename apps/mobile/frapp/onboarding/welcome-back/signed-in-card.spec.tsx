import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SignedInDevice } from "@repo/hooks/signed-in-devices";

const state = vi.hoisted(() => ({
  userId: "u-jordan" as string | null,
  devices: undefined as SignedInDevice[] | undefined,
  enabled: [] as (boolean | undefined)[],
  mutate: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return { ...actual, useChapterAccent: () => null };
});
vi.mock("@repo/hooks/use-user", () => ({
  useViewerUserId: () => state.userId,
}));
vi.mock("@repo/hooks/signed-in-devices", () => ({
  useSignedInDevices: (options?: { enabled?: boolean }) => {
    state.enabled.push(options?.enabled);
    return { data: state.devices };
  },
  useSignOutDevice: () => ({ mutate: state.mutate, isPending: false }),
}));

import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { SignedInCard } from "./signed-in-card";
import {
  owesSignedInCard,
  resetWelcomeBackMemoryForTests,
} from "./welcome-back-memory";

const device = (over: Partial<SignedInDevice>): SignedInDevice => ({
  session_id: "s",
  app: "mobile",
  platform: "ios",
  label: "iPhone 17",
  current: false,
  signed_in_at: null,
  last_seen_at: null,
  ...over,
});
const here = device({ session_id: "here", current: true });
const old = device({
  session_id: "old",
  label: "iPhone 13",
  last_seen_at: "2026-11-02T12:00:00.000Z",
});

/** The card the first channel shows once after Welcome back (#6564). */
describe("Signed in on this iPhone (#6564)", () => {
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(AsyncStorage.getItem).mockResolvedValue(null);
    resetWelcomeBackMemoryForTests();
    state.userId = "u-jordan";
    state.devices = [here, old];
    state.enabled = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  async function draw(hidden = false) {
    await act(async () => {
      tree = create(
        <FrappUi>
          <SignedInCard hidden={hidden} />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  }

  it("shows nothing, and reads nothing, when no card is owed", async () => {
    const words = await draw();
    expect(words).toBe("");
    expect(state.enabled).toEqual([]);
  });

  it("says this phone is signed in and names the old one still signed in", async () => {
    owesSignedInCard("u-jordan");
    const words = await draw();
    expect(words).toContain("Signed in on this iPhone 17");
    expect(words).toContain("Your iPhone 13 is still signed in.");
  });

  it("Sign it out signs the old phone out, then settles the card", async () => {
    owesSignedInCard("u-jordan");
    state.mutate.mockImplementation(
      (_id: string, handlers: { onSuccess: () => void }) =>
        handlers.onSuccess(),
    );
    await draw();
    await press.press(SIGNED_IN_CARD_WORDS.signOut);
    expect(state.mutate).toHaveBeenCalledWith("old", expect.anything());
    expect(screenText(tree!)).toBe("");
  });

  it("says so when signing out fails, and keeps the card", async () => {
    owesSignedInCard("u-jordan");
    state.mutate.mockImplementation(
      (_id: string, handlers: { onError: () => void }) => handlers.onError(),
    );
    await draw();
    await press.press(SIGNED_IN_CARD_WORDS.signOut);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: SIGNED_IN_CARD_WORDS.signOutFailed,
      }),
    );
    expect(screenText(tree!)).toContain("Your iPhone 13 is still signed in.");
  });

  it("with no other phone, offers only the dismiss, which settles it for good", async () => {
    owesSignedInCard("u-jordan");
    state.devices = [here, device({ app: "web", label: "Chrome on Windows" })];
    const words = await draw();
    expect(words).toContain(SIGNED_IN_CARD_WORDS.plain);
    expect(press.find(SIGNED_IN_CARD_WORDS.signOut)).toHaveLength(0);
    await press.press(SIGNED_IN_CARD_WORDS.dismiss);
    expect(screenText(tree!)).toBe("");
    expect(AsyncStorage.removeItem).toHaveBeenCalled();
  });

  it("is another account's on this phone: nothing", async () => {
    owesSignedInCard("u-someone-else");
    expect(await draw()).toBe("");
  });

  it("gives way to the Important line and a jump", async () => {
    owesSignedInCard("u-jordan");
    expect(await draw(true)).toBe("");
  });
});
