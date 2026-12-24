/** @vitest-environment jsdom */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * An invite a member opened with new Terms due, on its way through them: the
 * `(auth)` layout, which puts each screen in the last one's place, and the
 * hand-off beside it, which brings the invite back. Each is right alone, and
 * together they once lost it.
 */
const LINK = "https://app.frapp.live/join?token=tok-ktg";
const INVITE = "/join?token=tok-ktg";

const gate = vi.hoisted(() => ({ destination: "hold" as string }));
vi.mock("@/lib/onboarding/use-auth-gate", () => ({
  useAuthGateDestination: () => gate.destination,
  useChoosesChapter: () => false,
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ status: "authenticated" }),
}));
vi.mock("@repo/hooks", () => ({
  useListChapters: () => ({ isSuccess: true, data: [{ chapter_id: "oxd" }] }),
}));
vi.mock("@/lib/chat/last-channel", () => ({ launchFromSignIn: vi.fn() }));
const link = vi.hoisted(() => ({ url: null as string | null }));
vi.mock("expo-linking", () => ({ useURL: () => link.url }));

/** A router with a stack: the screen in front is the last one. */
const nav = vi.hoisted(() => {
  const heard = new Set<() => void>();
  let stack: string[] = [];
  const to = (next: string[]) => {
    stack = next;
    for (const listener of [...heard]) listener();
  };
  return {
    stack: () => stack,
    start: (href: string) => to([href]),
    subscribe: (listener: () => void) => {
      heard.add(listener);
      return () => void heard.delete(listener);
    },
    router: {
      push: (href: string) => to([...stack, href]),
      replace: (href: string) => to([...stack.slice(0, -1), href]),
    },
  };
});
vi.mock("expo-router", async () => {
  const { useEffect, useSyncExternalStore } = await import("react");
  return {
    useRouter: () => nav.router,
    usePathname: () =>
      useSyncExternalStore(nav.subscribe, nav.stack).at(-1)!.split("?")[0],
    Redirect: ({ href }: { href: string }) => {
      useEffect(() => nav.router.replace(href), [href]);
      return null;
    },
  };
});
// The frame's own part is `start-layout.spec.tsx`'s.
vi.mock("@/frapp/start/start-layout", async () => {
  const { Redirect, usePathname } = await import("expo-router");
  return {
    StartLayout: ({ to }: { to?: string | null }) => (
      <>
        {usePathname() === "/join" ? <Invite /> : null}
        {to ? <Redirect href={to as never} /> : null}
      </>
    ),
  };
});

import AuthLayout from "@/app/(auth)/_layout";
import { isBeforeAppPath } from "@/frapp/start/paths";
import {
  rememberInviteToken,
  resetRememberedInviteForTests,
} from "@/lib/onboarding/invite-token";
import { useInviteInHand } from "@/lib/onboarding/use-invite-in-hand";
import { useMemberInviteHandoff } from "@/lib/onboarding/use-member-invite-handoff";
import { usePathname } from "expo-router";

/** The invite's screen, as far as holding the invite goes. */
function Invite() {
  useInviteInHand("tok-ktg");
  return null;
}
/** Mounted before the routes, as `AppRuntime` is, so its effects run first. */
function Runtime() {
  useMemberInviteHandoff();
  return null;
}
function App() {
  return (
    <>
      <Runtime />
      {isBeforeAppPath(usePathname()) ? <AuthLayout /> : null}
    </>
  );
}

let tree: ReactTestRenderer | undefined;
/** The gate's next answer. */
const says = (destination: string) => {
  gate.destination = destination;
  act(() => {
    if (tree) tree.update(<App />);
    else tree = create(<App />);
  });
};

beforeEach(() => {
  resetRememberedInviteForTests();
  link.url = null;
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

it("is there after the Terms, for a member who signed in at it", () => {
  nav.start(INVITE);
  says("sign-in");
  // What a way in does, before it is used.
  rememberInviteToken("tok-ktg", { wentIn: true });
  says("hold");
  says("terms");
  expect(nav.stack()).toEqual(["/terms"]);
  says("tabs");
  expect(nav.stack()).toEqual(["/chat", INVITE]);
});

it("is there after the Terms, for a member whose link opened the app", () => {
  link.url = LINK;
  nav.start(INVITE);
  says("hold");
  says("terms");
  expect(nav.stack()).toEqual(["/terms"]);
  says("tabs");
  expect(nav.stack()).toEqual(["/chat", INVITE]);
});

it("stays where it is for a member with nothing to agree to", () => {
  link.url = LINK;
  nav.start(INVITE);
  says("hold");
  says("tabs");
  expect(nav.stack()).toEqual([INVITE]);
});
