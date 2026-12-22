import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SignedInDevice } from "@repo/hooks/signed-in-devices";

const state = vi.hoisted(() => ({
  devices: {
    data: undefined as SignedInDevice[] | undefined,
    isError: false,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(),
  },
  signOut: vi.fn(),
  signOutOthers: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  const search = await vi.importActual<
    typeof import("@repo/hooks/settings-search")
  >("@repo/hooks/settings-search");
  return {
    ...pages,
    ...search,
    useChapterAccent: () => null,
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
vi.mock("@/frapp/ui/toast", async () => {
  const actual =
    await vi.importActual<typeof import("@/frapp/ui/toast")>(
      "@/frapp/ui/toast",
    );
  return {
    ...actual,
    toast: state.toast,
    errorToast: (said: object) => state.toast({ ...said, tone: "error" }),
  };
});

import { DevicesScreen } from "@/frapp/settings/devices-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const NOV_2 = new Date(2026, 10, 2, 12).toISOString();

function device(over: Partial<SignedInDevice>): SignedInDevice {
  return {
    session_id: "s-old",
    app: "mobile",
    platform: "ios",
    label: "iPhone 13",
    current: false,
    signed_in_at: NOV_2,
    last_seen_at: NOV_2,
    ...over,
  };
}

const HERE = device({
  session_id: "s-here",
  label: "iPhone 17",
  current: true,
});
const OLD_PHONE = device({});
const BROWSER = device({
  session_id: "s-web",
  app: "web",
  platform: null,
  label: "Chrome on Windows",
});

/** Settings › Signed-in devices on the phone (#6564, `N-PhoneStates`). */
describe("the phone's Signed-in devices", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.devices = {
      data: [HERE, OLD_PHONE, BROWSER],
      isError: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <DevicesScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressable = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === label,
    );
  const hasPressable = (label: string) =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === label,
    ).length > 0;
  const press = async (label: string) => {
    await act(async () =>
      pressable(label).props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  it("heads the page with your room, then each device with its line", async () => {
    await draw();
    const said = screenText(tree!);
    const order = [
      "Signed-in devices",
      "Jordan Reyes",
      "Your room is open on 3 devices",
      "iPhone 17",
      "This phone",
      "Here",
      "iPhone 13",
      "Last used November 2",
      "Chrome on Windows",
      "Sign out everywhere else",
    ];
    const at = order.map((words) => said.indexOf(words));
    expect(
      at.every((index) => index >= 0),
      said,
    ).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("gives this phone no Sign out, and every other device one", async () => {
    await draw();
    expect(hasPressable("Sign out iPhone 17")).toBe(false);
    expect(hasPressable("Sign out iPhone 13")).toBe(true);
    expect(hasPressable("Sign out Chrome on Windows")).toBe(true);
  });

  it("signs one device out, and says so plainly when it couldn't", async () => {
    await draw();
    await press("Sign out iPhone 13");
    expect(state.signOut).toHaveBeenCalledWith("s-old", expect.anything());
    const { onError } = state.signOut.mock.calls[0]![1] as {
      onError: () => void;
    };
    onError();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't sign out iPhone 13.",
      }),
    );
  });

  it("asks before signing out everywhere else", async () => {
    await draw();
    await press("Sign out everywhere else");
    expect(state.signOutOthers).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Sign out everywhere else?");
    await press("Sign out");
    expect(state.signOutOthers).toHaveBeenCalledTimes(1);
  });

  it("leaves out Sign out everywhere else when this phone is the only one", async () => {
    state.devices.data = [HERE];
    await draw();
    const said = screenText(tree!);
    expect(said).toContain("Your room is open on 1 device");
    expect(said).not.toContain("Sign out everywhere else");
  });

  it("holds its shape until the devices are read, and says when they couldn't be", async () => {
    state.devices.data = undefined;
    await draw();
    let said = screenText(tree!);
    expect(said).toContain("Signed-in devices");
    expect(said).not.toContain("Jordan Reyes");
    expect(said).not.toContain("Sign out");
    act(() => tree?.unmount());
    state.devices = { ...state.devices, isError: true, error: new Error("x") };
    await draw();
    said = screenText(tree!);
    expect(said).toContain("Couldn't load your devices");
  });
});
