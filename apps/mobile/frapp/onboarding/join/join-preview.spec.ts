import { describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useNewFrappPreview: vi.fn() }));
vi.mock("@/lib/auth-session", () => ({ useAuthSession: vi.fn() }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { useNewFrappPreview } from "@repo/hooks";
import { useAuthSession } from "@/lib/auth-session";
import { joinFlowPath, isJoinFlowPath, latchesJoinFlow } from "./join-paths";
import { phoneNewFrappOf, useNewFrappMemory } from "./new-frapp-memory";
import {
  endJoinFlow,
  hydrateRememberedNewFrapp,
  joinPreviewOf,
  useJoinPreview,
  rememberNewFrapp,
  resetJoinPreviewForTests,
} from "./join-preview";
import { todayPathFor } from "./join-layout";

const off = { pending: false, on: false };
const on = { pending: false, on: true };

/**
 * Whether joining opens in the new Frapp on the phone (Cutover 4.2, #6560):
 * the account's switch when signed in, the phone's memory of it when not,
 * and the latch that keeps a flow in the new Frapp once it opened there.
 */
describe("joinPreviewOf", () => {
  it("holds until the session, and then the switch or the memory, has answered", () => {
    expect(
      joinPreviewOf({
        status: "hydrating",
        account: off,
        remembered: true,
        latched: false,
      }),
    ).toBe("hold");
    expect(
      joinPreviewOf({
        status: "authenticated",
        account: { pending: true, on: false },
        remembered: true,
        latched: false,
      }),
    ).toBe("hold");
    expect(
      joinPreviewOf({
        status: "unauthenticated",
        account: off,
        remembered: null,
        latched: false,
      }),
    ).toBe("hold");
  });

  it("asks the account's switch when signed in, whatever the phone remembers", () => {
    expect(
      joinPreviewOf({
        status: "authenticated",
        account: on,
        remembered: false,
        latched: false,
      }),
    ).toBe("new");
    expect(
      joinPreviewOf({
        status: "authenticated",
        account: off,
        remembered: true,
        latched: false,
      }),
    ).toBe("today");
  });

  it("asks the phone's memory signed out, so an invite's house shows before sign-in", () => {
    expect(
      joinPreviewOf({
        status: "unauthenticated",
        account: off,
        remembered: true,
        latched: false,
      }),
    ).toBe("new");
    expect(
      joinPreviewOf({
        status: "unauthenticated",
        account: off,
        remembered: false,
        latched: false,
      }),
    ).toBe("today");
  });

  it("keeps a flow that opened in the new Frapp there, though a new account's switch is off", () => {
    expect(
      joinPreviewOf({
        status: "authenticated",
        account: off,
        remembered: false,
        latched: true,
      }),
    ).toBe("new");
  });
});

describe("the phone's memory of the switch", () => {
  it("reads the new look when nothing is stored (#8023), and keeps what a read answered", async () => {
    resetJoinPreviewForTests();
    vi.mocked(AsyncStorage.setItem).mockClear();
    vi.mocked(AsyncStorage.getItem).mockResolvedValueOnce(null);
    await hydrateRememberedNewFrapp();
    // Already what it remembers: nothing to write.
    rememberNewFrapp(true);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    rememberNewFrapp(false);
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
      "frapp.mobile.new-frapp-on",
      "0",
    );
    rememberNewFrapp(true);
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
      "frapp.mobile.new-frapp-on",
      "1",
    );
    endJoinFlow();
  });

  it("keeps a stored pick of the previous look", async () => {
    resetJoinPreviewForTests();
    vi.mocked(AsyncStorage.setItem).mockClear();
    vi.mocked(AsyncStorage.getItem).mockResolvedValueOnce("0");
    await hydrateRememberedNewFrapp();
    rememberNewFrapp(false);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });
});

describe("joining's paths", () => {
  it("opens an invite's house by its token, and hands back to today's screens", () => {
    expect(joinFlowPath("tok en")).toBe("/x/join?token=tok%20en");
    expect(joinFlowPath(null)).toBe("/x/join");
    expect(isJoinFlowPath("/x/welcome")).toBe(true);
    expect(isJoinFlowPath("/join")).toBe(false);
    expect(todayPathFor("/x/join", "abc")).toBe("/join?token=abc");
    expect(todayPathFor("/x/join", null)).toBe("/join");
    expect(todayPathFor("/x/welcome", "abc")).toBe("/welcome");
  });

  it("hands founding and the chapter list back to today's wizard and picker (#6562)", () => {
    expect(todayPathFor("/x/found", null)).toBe("/create-chapter");
    expect(todayPathFor("/x/chapters", null)).toBe("/chapter-picker");
  });
});

describe("phoneNewFrappOf (#8023)", () => {
  it("is the account's answer, else the phone's memory", () => {
    expect(phoneNewFrappOf({ on: false }, true)).toBe(false);
    expect(phoneNewFrappOf({ on: true }, false)).toBe(true);
    expect(phoneNewFrappOf(undefined, true)).toBe(true);
    expect(phoneNewFrappOf(undefined, null)).toBeNull();
  });
});

describe("latchesJoinFlow (#6564 review)", () => {
  it("never latches from sign-in or the Terms prompt, today's or the new Frapp's", () => {
    for (const path of ["/sign-in", "/terms", "/x/sign-in", "/x/terms"]) {
      expect(latchesJoinFlow(path)).toBe(false);
    }
  });

  it("latches from joining's own routes", () => {
    for (const path of ["/join", "/welcome", "/x/join", "/x/welcome", "/x/welcome-back"]) {
      expect(latchesJoinFlow(path)).toBe(true);
    }
  });
});

describe("useJoinPreview's latch (#6564 review)", () => {
  function answerOn(latch: boolean): boolean {
    resetJoinPreviewForTests();
    vi.mocked(useAuthSession).mockReturnValue({
      status: "authenticated",
    } as ReturnType<typeof useAuthSession>);
    vi.mocked(useNewFrappPreview).mockReturnValue({
      isPending: false,
      fetchStatus: "idle",
      data: { on: true },
    } as unknown as ReturnType<typeof useNewFrappPreview>);
    let latched = false;
    function Probe() {
      useJoinPreview({ latch });
      latched = useNewFrappMemory().latched;
      return null;
    }
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(createElement(Probe));
    });
    act(() => tree.unmount());
    endJoinFlow();
    return latched;
  }

  it("a `new` answer on sign-in or Terms leaves the flow unlatched", () => {
    expect(answerOn(false)).toBe(false);
  });

  it("a `new` answer while joining latches it", () => {
    expect(answerOn(true)).toBe(true);
  });
});
