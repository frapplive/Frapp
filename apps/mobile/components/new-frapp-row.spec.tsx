import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({
  pathname: "/",
  params: {} as { landing?: string },
  replace: vi.fn(),
}));
const preview = vi.hoisted(() => ({
  read: { isPending: true, data: undefined } as {
    isPending: boolean;
    data?: { allowed: boolean; on: boolean };
  },
}));

vi.mock("expo-router", () => ({
  usePathname: () => nav.pathname,
  useGlobalSearchParams: () => nav.params,
  useRouter: () => ({ replace: nav.replace }),
}));
vi.mock("@repo/hooks", () => ({
  useNewFrappPreview: () => preview.read,
  useSetNewFrappPreview: () => ({ mutate: () => {}, isPending: false }),
}));
vi.mock("@/components/list-section", () => ({ ListRow: "ListRow" }));
vi.mock("@/lib/notifications/push", () => ({
  hasLaunchNotificationTap: () => false,
}));

import { useNewFrappLaunch } from "@/components/new-frapp-row";
import {
  chatLaunchTaken,
  claimChatLaunch,
  resetChatLaunchForTests,
} from "@/lib/chat/last-channel";

function Probe({ ready }: { ready: boolean }) {
  useNewFrappLaunch({ ready });
  return null;
}

describe("useNewFrappLaunch (#6443)", () => {
  let tree: ReactTestRenderer | undefined;
  const mount = () => {
    act(() => {
      tree = create(<Probe ready />);
    });
  };
  const rerender = () => {
    act(() => {
      tree?.update(<Probe ready />);
    });
  };

  beforeEach(() => {
    nav.pathname = "/";
    nav.params = {};
    nav.replace.mockClear();
    preview.read = { isPending: true, data: undefined };
    resetChatLaunchForTests();
  });
  afterEach(() => {
    act(() => tree?.unmount());
  });

  it("opens a switched-on account in the new Frapp from Chat home", () => {
    mount();
    expect(nav.replace).not.toHaveBeenCalled();
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    rerender();
    expect(nav.replace).toHaveBeenCalledWith("/x/messages");
  });

  it("replaces the last channel the launch jump opened before the read answered", () => {
    nav.pathname = "/chat-thread";
    nav.params = { landing: "1" };
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    mount();
    expect(nav.replace).toHaveBeenCalledWith("/x/messages");
  });

  it("leaves a screen a notification or a link opened", () => {
    nav.pathname = "/chat-thread";
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    mount();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("leaves the member where they are when the read answers after launch", () => {
    // Offline, or a busy server: the read answers minutes in, with the member
    // back on Chat home or still in the channel launch opened.
    resetChatLaunchForTests(Date.now() - 60_000);
    mount();
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    rerender();
    expect(nav.replace).not.toHaveBeenCalled();

    // And it has decided: nothing moves them later either.
    resetChatLaunchForTests();
    rerender();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("takes the launch from Chat home's jump when it opens the new Frapp", () => {
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    mount();
    expect(nav.replace).toHaveBeenCalledWith("/x/messages");
    // A jump Chat home has not claimed yet, and one it is still reading for.
    expect(claimChatLaunch()).toBe(false);
    expect(chatLaunchTaken()).toBe(true);
  });

  it("leaves the launch to Chat home when it does not open the new Frapp", () => {
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    mount();
    expect(chatLaunchTaken()).toBe(false);
    expect(claimChatLaunch()).toBe(true);
  });

  it("decides once a launch, so a tab that opens today's screen isn't sent back", () => {
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    mount();
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    rerender();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
