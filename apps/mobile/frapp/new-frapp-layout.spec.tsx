import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => ({
  value: { isPending: true, data: undefined } as {
    isPending: boolean;
    data?: { allowed: boolean; on: boolean };
  },
}));

vi.mock("expo-router", () => ({ Redirect: "Redirect", Slot: "Slot" }));
vi.mock("@repo/hooks", () => ({ useNewFrappPreview: () => read.value }));
vi.mock("@/frapp/shell/frapp-shell", () => ({ FrappShell: "FrappShell" }));

import NewFrappLayout from "@/app/(app)/(frapp)/x/_layout";

/**
 * The phone's new-app routes (#6443): only an account whose switch is on
 * stays in them. Anyone else who reaches `/x/...` (a link, a stale state, a
 * switch turned off elsewhere, a read that failed) goes to today's app.
 */
describe("the new Frapp's route guard on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => act(() => tree?.unmount()));
  const draw = () => {
    act(() => {
      tree = create(<NewFrappLayout />);
    });
    return tree!;
  };

  it("draws nothing while the switch is read", () => {
    read.value = { isPending: true };
    expect(draw().toJSON()).toBeNull();
  });

  it("draws the shell for an account whose switch is on", () => {
    read.value = { isPending: false, data: { allowed: true, on: true } };
    expect(draw().root.findAllByType("FrappShell" as never)).toHaveLength(1);
  });

  it.each([
    ["not on the allowlist", { isPending: false, data: { allowed: false, on: false } }],
    ["switched off", { isPending: false, data: { allowed: true, on: false } }],
    ["a failed read", { isPending: false, data: undefined }],
  ])("sends %s to today's app", (_, state) => {
    read.value = state;
    const redirects = draw().root.findAllByType("Redirect" as never);
    expect(redirects.map((r) => r.props.href)).toEqual(["/"]);
  });
});
