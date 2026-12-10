import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Callbacks = {
  onSuccess?: () => void;
  onError?: (error: unknown) => void;
};
type FailureCopy = { title: string; body: string };
const state = vi.hoisted(() => ({
  /** Set, it is what the shared failure copy answers, whatever failed. */
  copy: null as FailureCopy | null,
  pathname: "/events",
  read: { isSuccess: true, data: undefined } as {
    isSuccess: boolean;
    data?: { allowed: boolean; on: boolean };
  },
  mutate: vi.fn<(on: boolean, callbacks?: Callbacks) => void>(),
  toast: vi.fn(),
}));

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("@repo/hooks", async () => {
  const shared = await vi.importActual<
    typeof import("@repo/hooks/new-frapp-preview")
  >("@repo/hooks/new-frapp-preview");
  return {
    newFrappFailureCopy: (kind: "open" | "leave", error: unknown) =>
      state.copy ?? shared.newFrappFailureCopy(kind, error),
    useNewFrappPreview: () => state.read,
    useSetNewFrappPreview: () => ({ mutate: state.mutate, isPending: false }),
  };
});
vi.mock("@/lib/hooks/use-toast", () => ({ toast: state.toast }));
// The menu item without its menu: a press is its `onSelect`.
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenuItem: ({
    onSelect,
    children,
  }: {
    onSelect: (event: { preventDefault: () => void }) => void;
    children: ReactNode;
  }) => (
    <button
      type="button"
      onClick={() => onSelect({ preventDefault: () => {} })}
    >
      {children}
    </button>
  ),
}));

import { NewFrappCookieSync, NewFrappRow } from "./new-frapp-row";
import { NEW_FRAPP_COOKIE, readNewFrappCookie } from "@/frapp/preview.js";

const assign = vi.fn();
const reload = vi.fn();

beforeEach(() => {
  vi.stubGlobal("location", {
    ...window.location,
    protocol: "http:",
    assign,
    reload,
  });
  state.pathname = "/events";
  state.copy = null;
  state.read = { isSuccess: true, data: { allowed: true, on: false } };
  state.mutate.mockReset();
  state.toast.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  assign.mockReset();
  reload.mockReset();
  document.cookie = `${NEW_FRAPP_COOKIE}=; path=/; max-age=0`;
});

/**
 * "New Frapp" in your menu (#6443): it turns the account's switch on, and
 * only once the API has, sets this browser's cookie and opens Messages, which
 * the cookie now serves from the new app.
 */
describe("NewFrappRow", () => {
  const press = () =>
    fireEvent.click(screen.getByRole("button", { name: /^New Frapp/ }));

  it("draws nothing when the API answers allowed: false", () => {
    state.read = { isSuccess: true, data: { allowed: false, on: false } };
    render(<NewFrappRow />);
    expect(screen.queryByText("New Frapp")).toBeNull();
  });

  it("is tagged Beta, in the words the phone's row uses (#6484)", () => {
    render(<NewFrappRow />);
    expect(
      screen.getByRole("button", { name: "New Frapp Beta" }),
    ).toBeInTheDocument();
  });

  it("turns the switch on, and leaves nothing changed until the API answers", () => {
    render(<NewFrappRow />);
    press();

    expect(state.mutate).toHaveBeenCalledTimes(1);
    expect(state.mutate.mock.calls[0]![0]).toBe(true);
    expect(readNewFrappCookie()).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("then sets the cookie, closes the menu and opens Messages", () => {
    const cookieAtOpen: boolean[] = [];
    assign.mockImplementation(() => cookieAtOpen.push(readNewFrappCookie()));
    const onDone = vi.fn();
    render(<NewFrappRow onDone={onDone} />);
    press();
    state.mutate.mock.calls[0]![1]!.onSuccess!();

    expect(assign.mock.calls).toEqual([["/messages"]]);
    // Set before the page loads: without it /messages is today's page.
    expect(cookieAtOpen).toEqual([true]);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(state.toast).not.toHaveBeenCalled();
  });

  const fail = (error: unknown) => {
    render(<NewFrappRow />);
    press();
    state.mutate.mock.calls[0]![1]!.onError!(error);
  };

  it("says in plain words when the write got no answer, and goes nowhere", () => {
    fail(new TypeError("Failed to fetch"));

    expect(state.toast).toHaveBeenCalledWith({
      title:
        "Couldn't open the new Frapp. Check your connection and try again.",
      variant: "destructive",
    });
    expect(readNewFrappCookie()).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("tells an account the API refused that it can't preview, not to check its connection", () => {
    fail({ statusCode: 403, code: "new_frapp.not_allowed" });

    expect(state.toast).toHaveBeenCalledWith({
      title:
        "Couldn't open the new Frapp. This account can't preview the new Frapp.",
      variant: "destructive",
    });
    expect(assign).not.toHaveBeenCalled();
  });

  it("takes its words from the copy both apps share", () => {
    state.copy = { title: "Shared title", body: "Shared body." };
    fail({ statusCode: 500 });

    expect(state.toast).toHaveBeenCalledWith({
      title: "Shared title. Shared body.",
      variant: "destructive",
    });
  });
});

/**
 * The cookie follows the account (#6443): a switch flipped on the phone, or
 * in another browser, reaches this one on its next load.
 */
describe("NewFrappCookieSync", () => {
  const cookieOn = () => {
    document.cookie = `${NEW_FRAPP_COOKIE}=1; path=/`;
  };

  it("does nothing until the switch has been read", () => {
    state.read = { isSuccess: false, data: undefined };
    cookieOn();
    state.pathname = "/messages";
    render(<NewFrappCookieSync />);
    expect(readNewFrappCookie()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it("sets the cookie for a switch that is on, without reloading a page the new app doesn't have", () => {
    state.read = { isSuccess: true, data: { allowed: true, on: true } };
    // Activity: a page of today's app the new one has none for. (`/events`
    // stood here until the shell served Calendar there, #6447.)
    state.pathname = "/activity";
    render(<NewFrappCookieSync />);
    expect(readNewFrappCookie()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each(["/messages", "/messages/abc"])(
    "sets the cookie and reloads %s, which the new app serves",
    (pathname) => {
      const cookieAtReload: boolean[] = [];
      reload.mockImplementation(() =>
        cookieAtReload.push(readNewFrappCookie()),
      );
      state.read = { isSuccess: true, data: { allowed: true, on: true } };
      state.pathname = pathname;
      render(<NewFrappCookieSync />);
      expect(cookieAtReload).toEqual([true]);
    },
  );

  it("doesn't take /messagesx for a page under /messages", () => {
    state.read = { isSuccess: true, data: { allowed: true, on: true } };
    state.pathname = "/messagesx";
    render(<NewFrappCookieSync />);
    expect(readNewFrappCookie()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ["turned off elsewhere", { allowed: true, on: false }],
    ["taken off the allowlist", { allowed: false, on: false }],
  ])(
    "clears a cookie left on for a switch %s, without reloading",
    (_, data) => {
      cookieOn();
      state.read = { isSuccess: true, data };
      state.pathname = "/messages";
      render(<NewFrappCookieSync />);
      expect(readNewFrappCookie()).toBe(false);
      expect(reload).not.toHaveBeenCalled();
    },
  );

  it("leaves a cookie that already matches alone", () => {
    cookieOn();
    state.read = { isSuccess: true, data: { allowed: true, on: true } };
    state.pathname = "/messages";
    render(<NewFrappCookieSync />);
    expect(readNewFrappCookie()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });
});
