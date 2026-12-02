import { useEffect, type ReactElement } from "react";
import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StackRouter } from "expo-router/build/react-navigation/routers/StackRouter";

/**
 * The (app) stack through a preview round trip (#6443, audit finding 2).
 *
 * The other specs here pin which router call each control makes. This one
 * plays those calls, from the real components, through the stack router
 * expo-router ships, and reads the routes they leave: one set of tabs at the
 * bottom, at most one new shell over it, whatever order the member goes in.
 *
 * What is modelled by hand is small, and it is the part expo-router derives
 * from the route files (`getNavigateAction`): which (app) route an address
 * lives in ({@link TOP_ROUTE}), and that a call for the route already on top
 * goes to the navigator inside it and leaves this stack alone. What each call
 * then does to the stack is the installed router's own code.
 */
type Action = "PUSH" | "POP_TO" | "REPLACE" | "NAVIGATE";
type Route = { name: string; params?: { screen?: string } };
type Model = {
  routes: Route[];
  getInitial: () => unknown;
  rehydrate: (routes: Route[]) => unknown;
  apply: (type: Action, route: Route) => void;
};

const TOP_ROUTE: Record<string, Route> = {
  "/": { name: "(tabs)", params: { screen: "index" } },
  "/you": { name: "(tabs)", params: { screen: "you" } },
  "/events": { name: "events" },
  "/chat-thread": { name: "chat-thread" },
  "/x/messages": { name: "(frapp)/x", params: { screen: "messages" } },
};

const world = vi.hoisted(() => ({
  go: (type: string, href: string): void => {
    throw new Error(`router.${type}(${href}) before the model was built`);
  },
  pathname: (): string => "/",
  params: {} as { landing?: string },
  preview: { isPending: false, data: { allowed: true, on: false } } as {
    isPending: boolean;
    data?: { allowed: boolean; on: boolean };
  },
}));

vi.mock("expo-router", () => ({
  Slot: "Slot",
  // Each control here is drawn for one press, on the screen that has focus.
  useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  usePathname: () => world.pathname(),
  useGlobalSearchParams: () => world.params,
  useRouter: () => ({
    push: (href: string) => world.go("PUSH", href),
    dismissTo: (href: string) => world.go("POP_TO", href),
    replace: (href: string) => world.go("REPLACE", href),
    navigate: (href: string) => world.go("NAVIGATE", href),
  }),
}));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks/new-frapp-preview")>(
    "@repo/hooks/new-frapp-preview",
  )),
  useNewFrappPreview: () => world.preview,
  // The write always lands, as the API's does for an allowlisted account.
  useSetNewFrappPreview: () => ({
    isPending: false,
    mutate: (on: boolean, handlers: { onSuccess: () => void }) => {
      world.preview = { isPending: false, data: { allowed: true, on } };
      handlers.onSuccess();
    },
  }),
}));
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/components/list-section", () => ({ ListRow: "ListRow" }));
vi.mock("@/lib/notifications/push", () => ({
  hasLaunchNotificationTap: () => false,
}));

import NewFrappLayout from "@/app/(app)/(frapp)/x/_layout";
import NewFrappMessages from "@/app/(app)/(frapp)/x/messages";
import { NewFrappRow, useNewFrappLaunch } from "@/components/new-frapp-row";
import { FrappShell } from "@/frapp/shell/frapp-shell";
import { resetChatLaunchForTests } from "@/lib/chat/last-channel";

const stack = ((): Model => {
  const OPTIONS = {
    routeNames: ["(tabs)", "chat-thread", "events", "(frapp)/x"],
    routeParamList: {},
    routeGetIdList: {},
  };
  const router = StackRouter({});
  type State = ReturnType<typeof router.getInitialState>;
  let state: State = router.getInitialState(OPTIONS);
  const model: Model = {
    get routes() {
      return state.routes as Route[];
    },
    getInitial: () => (state = router.getInitialState(OPTIONS)),
    rehydrate: (routes) =>
      (state = router.getRehydratedState(
        { routes } as Parameters<typeof router.getRehydratedState>[0],
        OPTIONS,
      )),
    apply: (type, route) => {
      const next = router.getStateForAction(
        state,
        { type, payload: route } as Parameters<
          typeof router.getStateForAction
        >[1],
        OPTIONS,
      );
      if (next === null) throw new Error(`${type} ${route.name}: not handled`);
      state = next as State;
    },
  };
  return model;
})();

const top = () => stack.routes[stack.routes.length - 1]!;
const names = () => stack.routes.map((route) => route.name);
/** The tab the one set of tabs was last told to show. */
const tabShown = () => stack.routes[0]!.params?.screen ?? "index";

world.go = (type, href) => {
  const route = TOP_ROUTE[href];
  if (!route) throw new Error(`No model for ${href}`);
  if (top().name === route.name) return;
  stack.apply(type as Action, route);
};
world.pathname = () => {
  const route = top();
  if (route.name === "(tabs)") return tabShown() === "you" ? "/you" : "/";
  if (route.name === "(frapp)/x") return "/x/messages";
  return `/${route.name}`;
};

/** Draws `element`, runs `drive` on it, and takes it down again. */
function during(element: ReactElement, drive?: (press: Press) => void) {
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(element);
  });
  const press: Press = (match) => {
    const node = tree.root.find(
      (candidate) =>
        (candidate.type as unknown) === match.type &&
        (match.label === undefined ||
          candidate.props.accessibilityLabel === match.label),
    );
    act(() => node.props.onPress());
  };
  drive?.(press);
  act(() => tree.unmount());
}
type Press = (match: { type: string; label?: string }) => void;

const pressNewFrappRow = () =>
  during(<NewFrappRow />, (press) => press({ type: "ListRow" }));
const pressTab = (label: string) =>
  during(<FrappShell>{null}</FrappShell>, (press) =>
    press({ type: "Pressable", label }),
  );
const pressCurrentFrapp = () =>
  during(<NewFrappMessages />, (press) => press({ type: "Pressable", label: "Current Frapp" }));
function Launch() {
  useNewFrappLaunch({ ready: true });
  return null;
}

beforeEach(() => {
  stack.getInitial();
  world.params = {};
  world.preview = { isPending: false, data: { allowed: true, on: false } };
  resetChatLaunchForTests();
});

describe("the (app) stack through a new Frapp round trip", () => {
  it("keeps one set of tabs and one shell through Profile, New Frapp and Current Frapp", () => {
    // Launch opened the new Frapp over Chat home.
    world.preview = { isPending: false, data: { allowed: true, on: true } };
    stack.rehydrate([
      { name: "(tabs)", params: { screen: "index" } },
      { name: "(frapp)/x", params: { screen: "messages" } },
    ]);

    // Profile lands on the You tab of the tabs already there: not on a
    // second set, and not on the tab they were left showing.
    pressTab("Profile");
    expect(names()).toEqual(["(tabs)"]);
    expect(tabShown()).toBe("you");

    pressNewFrappRow();
    expect(names()).toEqual(["(tabs)", "(frapp)/x"]);

    pressCurrentFrapp();
    expect(names()).toEqual(["(tabs)"]);
    expect(tabShown()).toBe("index");
    expect(world.preview.data?.on).toBe(false);
  });

  it("turns it on from You, and back, over the same tabs", () => {
    stack.rehydrate([{ name: "(tabs)", params: { screen: "you" } }]);

    pressNewFrappRow();
    expect(world.preview.data?.on).toBe(true);
    expect(names()).toEqual(["(tabs)", "(frapp)/x"]);
    // You is still what back from the new Messages lands on.
    expect(tabShown()).toBe("you");

    pressCurrentFrapp();
    expect(names()).toEqual(["(tabs)"]);
    expect(world.preview.data?.on).toBe(false);
  });

  it("goes round as often as the member likes without growing", () => {
    for (let trip = 0; trip < 3; trip += 1) {
      pressNewFrappRow();
      expect(names()).toEqual(["(tabs)", "(frapp)/x"]);
      pressTab(trip % 2 === 0 ? "Profile" : "Chat");
      expect(names()).toEqual(["(tabs)"]);
    }
  });

  it("opens Calendar in the shell's place, or pops to the one already open", () => {
    pressNewFrappRow();
    pressTab("Calendar");
    expect(names()).toEqual(["(tabs)", "events"]);

    // A link that opened the new Frapp over Calendar.
    stack.rehydrate([
      { name: "(tabs)" },
      { name: "events" },
      { name: "(frapp)/x", params: { screen: "messages" } },
    ]);
    pressTab("Calendar");
    expect(names()).toEqual(["(tabs)", "events"]);
  });

  it("lands launch directly over Chat home, whichever read answered first", () => {
    world.preview = { isPending: false, data: { allowed: true, on: true } };

    // The switch answered before Chat home's jump to the last channel.
    during(<Launch />);
    expect(names()).toEqual(["(tabs)", "(frapp)/x"]);

    // The jump landed first: the new Frapp takes the channel's place.
    stack.rehydrate([{ name: "(tabs)" }, { name: "chat-thread" }]);
    world.params = { landing: "1" };
    resetChatLaunchForTests();
    during(<Launch />);
    expect(names()).toEqual(["(tabs)", "(frapp)/x"]);
  });

  it("sends a link an account may not follow back to the tabs under it", () => {
    // A cold `frapp://x/messages`: the stack's anchor puts the tabs under it.
    stack.rehydrate([
      { name: "(tabs)" },
      { name: "(frapp)/x", params: { screen: "messages" } },
    ]);
    world.preview = { isPending: false, data: { allowed: false, on: false } };
    during(<NewFrappLayout />);
    expect(names()).toEqual(["(tabs)"]);
  });

  it("would stack a second copy with the calls these replaced", () => {
    // What `navigate` from a shell tab and `replace` from the You row did,
    // so this model is known to show the fault the calls above avoid.
    stack.rehydrate([
      { name: "(tabs)" },
      { name: "(frapp)/x", params: { screen: "messages" } },
    ]);
    world.go("NAVIGATE", "/you");
    expect(names()).toEqual(["(tabs)", "(frapp)/x", "(tabs)"]);
    world.go("REPLACE", "/x/messages");
    expect(names()).toEqual(["(tabs)", "(frapp)/x", "(frapp)/x"]);
  });
});
