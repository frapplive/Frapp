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

import { useNewFrappLaunch } from "@/components/new-frapp-row";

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

  it("decides once a launch, so a tab that opens today's screen isn't sent back", () => {
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    mount();
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    rerender();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
