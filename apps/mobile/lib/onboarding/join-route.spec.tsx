/** @vitest-environment jsdom */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { useGlobalSearchParams, useLocalSearchParams } from "expo-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/frapp/start/invite/invite-flow", () => ({
  InviteFlow: "InviteFlow",
}));
vi.mock("@/frapp/start/find/find-flow", () => ({ FindFlow: "FindFlow" }));

import JoinRoute from "@/app/(auth)/join";
import {
  rememberInviteToken,
  resetRememberedInviteForTests,
} from "@/lib/onboarding/invite-token";

const TOKEN = "5b0f7a52-4c1e-4a35-9d0e-6f1f2b7c8d90";

/** `/join`, tested here because a spec under `app/` ships as a route module. */
let tree: ReactTestRenderer | undefined;
const drawn = () => {
  act(() => {
    if (tree) tree.update(<JoinRoute />);
    else tree = create(<JoinRoute />);
  });
  const { type, props } = tree!.root.children[0] as {
    type: unknown;
    props: Record<string, unknown>;
  };
  return [type, props.token ?? props.href];
};
const address = (params: Record<string, string>) =>
  vi.mocked(useLocalSearchParams).mockReturnValue(params);

beforeEach(() => {
  resetRememberedInviteForTests();
  address({});
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

it("is an invite's own house, which a chat opened over it leaves as it is", () => {
  address({ token: TOKEN });
  expect(drawn()).toEqual(["InviteFlow", TOKEN]);
  // The address in front is the chat's now.
  vi.mocked(useGlobalSearchParams).mockReturnValue({ channel: "general" });
  expect(drawn()).toEqual(["InviteFlow", TOKEN]);
});

it("is the invite the phone remembers, and else a search", () => {
  expect(drawn()).toEqual(["FindFlow", undefined]);
  act(() => rememberInviteToken(TOKEN));
  expect(drawn()).toEqual(["Redirect", `/join?token=${TOKEN}`]);
});
