import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SignedInDevice } from "@repo/hooks/signed-in-devices";

const state = vi.hoisted(() => ({
  devices: {
    data: undefined as SignedInDevice[] | undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(),
  },
  signOut: vi.fn(),
  signOutOthers: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useCurrentUser: () => ({
      data: { display_name: "Jordan Reyes", avatar_url: null },
    }),
  };
});
vi.mock("@repo/hooks/signed-in-devices", async () => {
  const actual = await vi.importActual<
    typeof import("@repo/hooks/signed-in-devices")
  >("@repo/hooks/signed-in-devices");
  return {
    ...actual,
    useSignedInDevices: () => state.devices,
    useSignOutDevice: () => ({ mutate: state.signOut, isPending: false }),
    useSignOutOtherDevices: () => ({
      mutate: state.signOutOthers,
      isPending: false,
    }),
  };
});

import { settingsPageById } from "@repo/hooks";
import { DevicesPage } from "./devices-page";

const NOV_2 = new Date(2026, 10, 2, 12).toISOString();

function device(over: Partial<SignedInDevice>): SignedInDevice {
  return {
    session_id: "s-phone",
    app: "mobile",
    platform: "ios",
    label: "iPhone 17",
    current: false,
    signed_in_at: NOV_2,
    last_seen_at: NOV_2,
    ...over,
  };
}

const HERE = device({
  session_id: "s-here",
  app: "web",
  platform: null,
  label: "Chrome on Mac",
  current: true,
});
const OLD_PHONE = device({ session_id: "s-old", label: "iPhone 13" });
const LAPTOP = device({
  session_id: "s-mac",
  app: "desktop",
  platform: "mac",
  label: "Frapp desktop on Mac",
});

function rowOf(label: string) {
  return screen.getByText(label).closest('[role="listitem"]') as HTMLElement;
}

describe("Signed-in devices on web (#6564)", () => {
  beforeEach(() => {
    state.devices = {
      data: [HERE, OLD_PHONE, LAPTOP],
      isPending: false,
      isError: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    };
    state.signOut.mockReset();
    state.signOutOthers.mockReset();
    toast.mockReset();
  });

  it("heads the page with your room and how many devices it is open on", () => {
    render(<DevicesPage />);
    expect(screen.getByText("Jordan Reyes")).toBeInTheDocument();
    expect(
      screen.getByText("Your room is open on 3 devices"),
    ).toBeInTheDocument();
  });

  it("says This browser and Here for the one in your hand, with no Sign out", () => {
    render(<DevicesPage />);
    const here = within(rowOf("Chrome on Mac"));
    expect(here.getByText("This browser")).toBeInTheDocument();
    expect(here.getByText("Here")).toBeInTheDocument();
    expect(here.queryByRole("button", { name: /Sign out/ })).toBeNull();
  });

  it("says when each other device was last used, and nowhere", () => {
    render(<DevicesPage />);
    expect(
      within(rowOf("iPhone 13")).getByText("Last used November 2"),
    ).toBeInTheDocument();
    expect(
      within(rowOf("Frapp desktop on Mac")).getByRole("button", {
        name: "Sign out Frapp desktop on Mac",
      }),
    ).toBeInTheDocument();
  });

  it("signs one device out, and says so plainly when it couldn't", async () => {
    render(<DevicesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Sign out iPhone 13" }),
    );
    expect(state.signOut).toHaveBeenCalledWith("s-old", expect.anything());
    const { onError } = state.signOut.mock.calls[0]![1] as {
      onError: () => void;
    };
    onError();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't sign out iPhone 13.",
      }),
    );
  });

  it("asks before signing out everywhere else, and only then signs out", async () => {
    render(<DevicesPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Sign out everywhere else" }),
    );
    expect(state.signOutOthers).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", {
      name: "Sign out everywhere else?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Sign out" }),
    );
    expect(state.signOutOthers).toHaveBeenCalledTimes(1);
  });

  it("leaves out Sign out everywhere else when this is the only device", () => {
    state.devices.data = [HERE];
    render(<DevicesPage />);
    expect(
      screen.getByText("Your room is open on 1 device"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign out everywhere else" }),
    ).toBeNull();
  });

  it("holds its shape while loading, and says so when it couldn't load", () => {
    state.devices = { ...state.devices, data: undefined, isPending: true };
    const { unmount } = render(<DevicesPage />);
    expect(screen.queryByText("Jordan Reyes")).toBeNull();
    // Named by the page, as the phone's is, never by its failure line.
    expect(
      screen.getByRole("status", { name: settingsPageById("devices").title }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Couldn't load your devices" }),
    ).toBeNull();
    unmount();
    state.devices = {
      ...state.devices,
      isPending: false,
      isError: true,
      error: new Error("no"),
    };
    render(<DevicesPage />);
    expect(screen.getByText("Couldn't load your devices")).toBeInTheDocument();
  });
});
