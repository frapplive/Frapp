import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  card: {} as Record<string, unknown>,
  signOutOther: vi.fn(),
  close: vi.fn(),
  onSignedOut: (() => undefined) as (label: string) => void,
  push: {} as Record<string, unknown>,
  pushRead: vi.fn(),
  turnOn: vi.fn(async () => undefined),
  dismiss: vi.fn(),
  keyboard: false,
}));
const said = vi.hoisted(() => ({ toast: vi.fn() }));

vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return { ...actual, useChapterAccent: () => null };
});
vi.mock("@repo/hooks/signed-in-card", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSignedInCard: (options: { onSignedOut: (label: string) => void }) => {
    state.onSignedOut = options.onSignedOut;
    return {
      note: null,
      back: false,
      failed: false,
      signOutOther: state.signOutOther,
      close: state.close,
      ...state.card,
    };
  },
}));
vi.mock("@/lib/notifications/use-push-primer", () => ({
  usePushReminder: () => {
    state.pushRead();
    return {
      show: true,
      action: "ask",
      isRequesting: false,
      turnOn: state.turnOn,
      dismiss: state.dismiss,
      ...state.push,
    };
  },
}));
vi.mock("@/lib/use-keyboard-up", () => ({
  useKeyboardUp: () => state.keyboard,
}));

import { signedInNote } from "@repo/hooks/signed-in-card";
import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import { SignedInCard } from "./signed-in-card";

const noteOn = (label: string) =>
  signedInNote(label, { pending: false, onPress: state.signOutOther });
const OLD = noteOn("iPhone 13");

describe("just signed in on this phone", () => {
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    state.card = { note: OLD, back: true };
    state.push = {};
    state.keyboard = false;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  async function draw() {
    await act(async () => {
      tree = create(
        <FrappUi>
          <SignedInCard />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  }

  it("names the old phone and says notifications are off", async () => {
    const words = await draw();
    expect(words).toContain("Your iPhone 13 is still signed in");
    expect(words).toContain(SIGNED_IN_CARD_WORDS.notificationsOff);
    await press.press(SIGNED_IN_CARD_WORDS.signOut);
    expect(state.signOutOther).toHaveBeenCalledTimes(1);
    await press.press(SIGNED_IN_CARD_WORDS.turnOn);
    expect(state.turnOn).toHaveBeenCalledTimes(1);
  });

  it("says a phone it can't name is another phone", async () => {
    state.card = { note: noteOn("Unknown device") };
    expect(await draw()).toContain("Your other phone is still signed in");
  });

  it("opens the phone's settings where the system can't ask again, and says so", async () => {
    state.push = { action: "settings" };
    const words = await draw();
    expect(words).toContain(SIGNED_IN_CARD_WORDS.openSettings);
    expect(words).not.toContain(SIGNED_IN_CARD_WORDS.turnOn);
  });

  it("each row stands on its own, and nothing shows with neither", async () => {
    state.push = { show: false };
    expect(await draw()).not.toContain(SIGNED_IN_CARD_WORDS.notificationsOff);
    act(() => tree?.unmount());
    state.push = {};
    state.card = { back: true };
    expect(await draw()).not.toContain("still signed in");
    act(() => tree?.unmount());
    state.push = { show: false };
    expect(await draw()).toBe("");
  });

  it("asks nothing about notifications of someone who isn't back", async () => {
    state.card = { note: OLD };
    expect(await draw()).not.toContain(SIGNED_IN_CARD_WORDS.notificationsOff);
    act(() => tree?.unmount());
    state.card = {};
    expect(await draw()).toBe("");
    expect(state.pushRead).not.toHaveBeenCalled();
  });

  it("closing it is a no to notifications too, where it asked", async () => {
    await draw();
    await press.press(SIGNED_IN_CARD_WORDS.dismiss);
    expect(state.close).toHaveBeenCalledTimes(1);
    expect(state.dismiss).toHaveBeenCalledTimes(1);
    act(() => tree?.unmount());
    state.push = { show: false };
    await draw();
    await press.press(SIGNED_IN_CARD_WORDS.dismiss);
    expect(state.close).toHaveBeenCalledTimes(2);
    expect(state.dismiss).toHaveBeenCalledTimes(1);
  });

  it("is out of the way while the member types", async () => {
    state.keyboard = true;
    expect(await draw()).toBe("");
  });

  it("says which phone was signed out, and when it wasn't", async () => {
    await draw();
    act(() => state.onSignedOut("iPhone 13"));
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Your iPhone 13 is signed out." }),
    );
    act(() => tree?.unmount());
    state.card = { note: OLD, failed: true };
    await draw();
    expect(said.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tone: "error",
        line: SIGNED_IN_CARD_WORDS.signOutFailed,
      }),
    );
  });
});
