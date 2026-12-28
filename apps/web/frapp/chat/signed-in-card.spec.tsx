import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  card: {} as Record<string, unknown>,
  settled: undefined as readonly string[] | undefined,
  signOutOther: vi.fn(),
  close: vi.fn(),
  onSignedOut: (() => undefined) as (label: string) => void,
}));
const said = vi.hoisted(() => ({ toast: vi.fn() }));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks/signed-in-card", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSignedInCard: (options: {
    settled: readonly string[] | undefined;
    onSignedOut: (label: string) => void;
  }) => {
    state.settled = options.settled;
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

import { signedInNote } from "@repo/hooks/signed-in-card";
import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { SignedInCard } from "./signed-in-card";
import {
  resetSignedInMemoryForTests,
  settleSignedIn,
} from "./signed-in-memory";

const KEY = "frapp.web.accounts-held";
const noteOn = (label: string) =>
  signedInNote(label, { pending: false, onPress: state.signOutOther });
const OLD = noteOn("iPhone 13");
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  resetSignedInMemoryForTests();
  state.card = { note: OLD, back: true };
});

describe("just signed in on this browser", () => {
  it("names the phone still signed in, and signs it out from here", async () => {
    render(<SignedInCard />);
    expect(screen.getByText("Your iPhone 13 is still signed in")).toBeTruthy();
    await userEvent.click(button(SIGNED_IN_CARD_WORDS.signOut));
    expect(state.signOutOther).toHaveBeenCalledTimes(1);
    await userEvent.click(button(SIGNED_IN_CARD_WORDS.dismiss));
    expect(state.close).toHaveBeenCalledTimes(1);
  });

  it("shows nothing with no phone to name", () => {
    state.card = { back: true };
    expect(render(<SignedInCard />).container.textContent).toBe("");
  });

  it("says which phone was signed out, and when it wasn't", () => {
    render(<SignedInCard />);
    state.onSignedOut("iPhone 13");
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Your iPhone 13 is signed out." }),
    );
    state.card = { note: OLD, failed: true };
    render(<SignedInCard />);
    expect(said.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tone: "error",
        line: SIGNED_IN_CARD_WORDS.signOutFailed,
      }),
    );
  });
});

describe("the browser's settled accounts", () => {
  it("reads what an earlier visit left, and adds to it", () => {
    window.localStorage.setItem(KEY, '["u-old"]');
    render(<SignedInCard />);
    expect(state.settled).toEqual(["u-old"]);
    settleSignedIn("u-new");
    expect(window.localStorage.getItem(KEY)).toBe('["u-old","u-new"]');
  });

  it("never drops an account another tab settled since this one read", () => {
    settleSignedIn("u-here");
    window.localStorage.setItem(KEY, '["u-here","u-other-tab"]');
    settleSignedIn("u-next");
    const written = JSON.parse(
      window.localStorage.getItem(KEY) ?? "[]",
    ) as string[];
    expect([...written].sort()).toEqual(["u-here", "u-next", "u-other-tab"]);
    expect(written.at(-1)).toBe("u-next");
  });

  it("keeps going when storage is refused", () => {
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    try {
      settleSignedIn("u1");
      render(<SignedInCard />);
      expect(state.settled).toEqual(["u1"]);
    } finally {
      setItem.mockRestore();
    }
  });
});
