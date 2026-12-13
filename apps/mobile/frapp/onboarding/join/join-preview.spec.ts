import { describe, expect, it, vi } from "vitest";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useNewFrappPreview: vi.fn() }));
vi.mock("@/lib/auth-session", () => ({ useAuthSession: vi.fn() }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { joinFlowPath, isJoinFlowPath } from "./join-paths";
import {
  endJoinFlow,
  hydrateRememberedNewFrapp,
  joinPreviewOf,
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
  it("reads off when nothing is stored, and keeps what a read answered", async () => {
    resetJoinPreviewForTests();
    vi.mocked(AsyncStorage.getItem).mockResolvedValueOnce(null);
    await hydrateRememberedNewFrapp();
    rememberNewFrapp(true);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      "frapp.mobile.new-frapp-on",
      "1",
    );
    rememberNewFrapp(false);
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
      "frapp.mobile.new-frapp-on",
      "0",
    );
    endJoinFlow();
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
