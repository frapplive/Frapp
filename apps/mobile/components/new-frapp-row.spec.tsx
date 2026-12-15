import { useEffect } from "react";
import { Alert } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({
  pathname: "/",
  params: {} as { landing?: string },
  push: vi.fn(),
  dismissTo: vi.fn(),
  replace: vi.fn(),
  navigate: vi.fn(),
  /** What the mounted screen runs each time it has focus again. */
  onFocus: new Set<() => void>(),
}));
const preview = vi.hoisted(() => ({
  read: { isPending: true, data: undefined } as {
    isPending: boolean;
    data?: { allowed: boolean; on: boolean };
  },
  writing: false,
  mutate: vi.fn(),
  /** Set, it is what the shared failure copy answers, whatever failed. */
  copy: null as { title: string; body: string } | null,
}));

vi.mock("expo-router", () => ({
  usePathname: () => nav.pathname,
  useGlobalSearchParams: () => nav.params,
  // On mount, as a focused screen runs it, and again on `refocus()`.
  useFocusEffect: (effect: () => void) => {
    useEffect(() => {
      effect();
      nav.onFocus.add(effect);
      return () => {
        nav.onFocus.delete(effect);
      };
    }, [effect]);
  },
  useRouter: () => ({
    push: nav.push,
    dismissTo: nav.dismissTo,
    replace: nav.replace,
    navigate: nav.navigate,
  }),
}));
vi.mock("@repo/hooks", async () => {
  const shared = await vi.importActual<
    typeof import("@repo/hooks/new-frapp-preview")
  >("@repo/hooks/new-frapp-preview");
  return {
    newFrappFailureCopy: (kind: "open" | "leave", error: unknown) =>
      preview.copy ?? shared.newFrappFailureCopy(kind, error),
    useNewFrappPreview: () => preview.read,
    useSetNewFrappPreview: () => ({
      mutate: preview.mutate,
      isPending: preview.writing,
    }),
  };
});
/** The phone's memory of the look (#8023): what a past run left. */
const memory = vi.hoisted(() => ({
  remembered: false as boolean | null,
  remember: vi.fn(),
}));
vi.mock("@/frapp/onboarding/join/new-frapp-memory", async () => ({
  phoneNewFrappOf: (
    await vi.importActual<
      typeof import("@/frapp/onboarding/join/new-frapp-memory")
    >("@/frapp/onboarding/join/new-frapp-memory")
  ).phoneNewFrappOf,
  useNewFrappMemory: () => ({ remembered: memory.remembered, latched: false }),
  useRememberPreviewAnswer: (read: { data?: { on?: boolean } }) => {
    memory.remember(read.data?.on);
  },
}));
vi.mock("@/components/list-section", () => ({ ListRow: "ListRow" }));
vi.mock("@/lib/notifications/push", () => ({
  hasLaunchNotificationTap: () => false,
}));

import {
  NEW_FRAPP_HOME,
  NewFrappRow,
  isNewFrappPath,
  useNewFrappLaunch,
} from "@/components/new-frapp-row";
import { HOME_PATH } from "@/frapp/shell/places";
import {
  chatLaunchTaken,
  claimChatLaunch,
  resetChatLaunchForTests,
  standAsideForTap,
} from "@/lib/chat/last-channel";

type WriteHandlers = {
  onSuccess: () => void;
  onError: (error: unknown) => void;
};

let tree: ReactTestRenderer | undefined;

beforeEach(() => {
  nav.pathname = "/";
  nav.params = {};
  vi.clearAllMocks();
  preview.read = { isPending: true, data: undefined };
  preview.writing = false;
  preview.copy = null;
  // The launch as it was before #8023: waiting for the account's answer.
  memory.remembered = false;
  resetChatLaunchForTests();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

/** You has focus again: the screen pushed over it was closed. */
function refocus() {
  act(() => {
    for (const effect of [...nav.onFocus]) effect();
  });
}

/** No call that puts a route in another's place, or stacks a second copy. */
function expectNoStackedCopy() {
  expect(nav.replace).not.toHaveBeenCalled();
  expect(nav.navigate).not.toHaveBeenCalled();
}

function Probe({ ready }: { ready: boolean }) {
  useNewFrappLaunch({ ready });
  return null;
}

describe("useNewFrappLaunch (#6443)", () => {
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
  const expectNoMove = () => {
    expect(nav.push).not.toHaveBeenCalled();
    expect(nav.dismissTo).not.toHaveBeenCalled();
    expectNoStackedCopy();
  };

  it("opens a switched-on account in the new Frapp over Chat home", () => {
    mount();
    expectNoMove();
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    rerender();
    // Pushed, so Chat home stays under it: `dismissTo` from the tabs would
    // put the new Frapp in their place.
    expect(nav.push).toHaveBeenCalledWith("/x/chat");
    expect(nav.dismissTo).not.toHaveBeenCalled();
    expectNoStackedCopy();
  });

  it("takes the place of the last channel the launch jump opened before the read answered", () => {
    nav.pathname = "/chat-thread";
    nav.params = { landing: "1" };
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    mount();
    // Not pushed over the channel: leaving the new Frapp lands on Chat
    // home, as it does when the read answers first.
    expect(nav.dismissTo).toHaveBeenCalledWith("/x/chat");
    expect(nav.push).not.toHaveBeenCalled();
    expectNoStackedCopy();
  });

  it("leaves a screen a notification or a link opened", () => {
    nav.pathname = "/chat-thread";
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    mount();
    expectNoMove();
  });

  it("leaves the member where they are when the read answers after launch", () => {
    // Offline, or a busy server: the read answers minutes in, with the member
    // back on Chat home or still in the channel launch opened.
    resetChatLaunchForTests(Date.now() - 60_000);
    mount();
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    rerender();
    expectNoMove();

    // And it has decided: nothing moves them later either.
    resetChatLaunchForTests();
    rerender();
    expectNoMove();
  });

  it("takes the launch from Chat home's jump when it opens the new Frapp", () => {
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    mount();
    expect(nav.push).toHaveBeenCalledWith("/x/chat");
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
    expectNoMove();
  });
});

describe("the launch by the phone's memory (#8023)", () => {
  const mount = (ready = true) => {
    act(() => {
      tree = create(<Probe ready={ready} />);
    });
  };
  const rerender = (ready = true) => {
    act(() => {
      tree?.update(<Probe ready={ready} />);
    });
  };

  it("a phone that remembers the new look opens it at once, before the API answers", () => {
    memory.remembered = true;
    mount();
    expect(nav.push).toHaveBeenCalledWith("/x/chat");
    expect(chatLaunchTaken()).toBe(true);
  });

  it("waits for the auth gate before it moves", () => {
    memory.remembered = true;
    mount(false);
    expect(nav.push).not.toHaveBeenCalled();
    rerender(true);
    expect(nav.push).toHaveBeenCalledWith("/x/chat");
  });

  it("waits while the memory is unread", () => {
    memory.remembered = null;
    mount();
    expect(nav.push).not.toHaveBeenCalled();
    memory.remembered = true;
    rerender();
    expect(nav.push).toHaveBeenCalledWith("/x/chat");
  });

  it("a phone that remembers the previous look still moves when the account answers the new one", () => {
    memory.remembered = false;
    mount();
    expect(nav.push).not.toHaveBeenCalled();
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    rerender();
    expect(nav.push).toHaveBeenCalledWith("/x/chat");
  });

  it("the account's answer wins over the memory", () => {
    memory.remembered = true;
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    mount();
    expect(nav.push).not.toHaveBeenCalled();
    expect(chatLaunchTaken()).toBe(false);
  });

  it("stands aside for a notification tap, which decides where the launch goes", () => {
    memory.remembered = true;
    standAsideForTap();
    mount();
    expect(nav.push).not.toHaveBeenCalled();
    expect(nav.dismissTo).not.toHaveBeenCalled();
  });

  it("writes every answer to the phone's memory", () => {
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    mount();
    expect(memory.remember).toHaveBeenLastCalledWith(false);
  });
});

describe("NewFrappRow (#6443)", () => {
  const press = () => {
    act(() => {
      tree = create(<NewFrappRow />);
    });
    const row = tree!.root.findByType("ListRow" as never);
    act(() => row.props.onPress());
    return row;
  };
  const handlers = () => preview.mutate.mock.calls.at(-1)![1] as WriteHandlers;

  it("is tagged Beta, in the words web's row uses (#6484)", () => {
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    act(() => {
      tree = create(<NewFrappRow />);
    });
    const row = tree!.root.findByType("ListRow" as never);
    expect(row.props.label).toBe("New Frapp");
    expect(row.props.trailing.props.label).toBe("Beta");
    expect(row.props.accessibilityHint).toMatch(/^Beta\. /);
  });

  it("draws nothing when the API answers allowed: false", () => {
    preview.read = { isPending: false, data: { allowed: false, on: false } };
    act(() => {
      tree = create(<NewFrappRow />);
    });
    expect(tree!.toJSON()).toBeNull();
  });

  it("turns the switch on, then opens the new Frapp over You", () => {
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    expect(press().props.value).toBe("Off");
    expect(preview.mutate).toHaveBeenCalledTimes(1);
    expect(preview.mutate.mock.calls[0]![0]).toBe(true);
    // Nothing opens until the write is in.
    expect(nav.push).not.toHaveBeenCalled();

    act(() => handlers().onSuccess());
    expect(nav.push).toHaveBeenCalledTimes(1);
    expect(nav.push).toHaveBeenCalledWith("/x/chat");
    expect(nav.dismissTo).not.toHaveBeenCalled();
    expectNoStackedCopy();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it("opens the new Frapp without a write when the switch is already on", () => {
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    expect(press().props.value).toBe("On");
    expect(preview.mutate).not.toHaveBeenCalled();
    expect(nav.push).toHaveBeenCalledWith("/x/chat");
    expect(nav.dismissTo).not.toHaveBeenCalled();
    expectNoStackedCopy();
  });

  it("opens it once for a double tap, and again after coming back to You", () => {
    preview.read = { isPending: false, data: { allowed: true, on: true } };
    const row = press();
    // The second press of a double tap, before the new screen covers You.
    act(() => row.props.onPress());
    expect(nav.push.mock.calls).toEqual([["/x/chat"]]);

    // Back on You, the row opens it again.
    refocus();
    act(() => row.props.onPress());
    expect(nav.push.mock.calls).toEqual([["/x/chat"], ["/x/chat"]]);
  });

  it("opens it once when a write is answered twice", () => {
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    press();
    const first = handlers();
    act(() => first.onSuccess());
    act(() => first.onSuccess());
    expect(nav.push.mock.calls).toEqual([["/x/chat"]]);
  });

  it("does nothing while a write is out", () => {
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    preview.writing = true;
    press();
    expect(preview.mutate).not.toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("says a failed switch failed, and offers the same write again", () => {
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    press();
    act(() => handlers().onError(new TypeError("Network request failed")));

    expect(nav.push).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    const [title, body, buttons] = vi.mocked(Alert.alert).mock.calls[0]!;
    expect(title).toBe("Couldn't open the new Frapp");
    expect(body).toBe("Check your connection and try again.");
    expect(buttons?.map((button) => button.text)).toEqual([
      "Not now",
      "Try again",
    ]);

    act(() => buttons!.find((b) => b.text === "Try again")!.onPress!());
    expect(preview.mutate).toHaveBeenCalledTimes(2);
    expect(preview.mutate.mock.calls[1]![0]).toBe(true);
    act(() => handlers().onSuccess());
    expect(nav.push).toHaveBeenCalledWith("/x/chat");
  });

  it("tells an account the API refused that it can't preview, with no second try", () => {
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    press();
    act(() =>
      handlers().onError({ statusCode: 403, code: "new_frapp.not_allowed" }),
    );
    // Its connection is fine and trying again can't work, so neither is said.
    expect(Alert.alert).toHaveBeenCalledWith(
      "Couldn't open the new Frapp",
      "This account can't preview the new Frapp.",
    );
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("takes its words from the copy both apps share", () => {
    preview.copy = { title: "Shared title", body: "Shared body." };
    preview.read = { isPending: false, data: { allowed: true, on: false } };
    press();
    act(() => handlers().onError({ statusCode: 400 }));
    expect(Alert.alert).toHaveBeenCalledWith("Shared title", "Shared body.");
  });
});

describe("where the new Frapp opens", () => {
  it("is the page the new shell calls home", () => {
    // Typed here so `lib/routes.spec.ts` checks it against the route files;
    // the gate sends a stray account to `HOME_PATH`, and the two must agree.
    expect(NEW_FRAPP_HOME).toBe(HOME_PATH);
  });

  it("knows the new Frapp's routes from the current app's", () => {
    expect(isNewFrappPath("/x")).toBe(true);
    expect(isNewFrappPath("/x/chat")).toBe(true);
    expect(isNewFrappPath("/")).toBe(false);
    expect(isNewFrappPath("/xylophone")).toBe(false);
  });
});
