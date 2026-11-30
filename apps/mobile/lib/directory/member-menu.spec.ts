import { Alert } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  confirmRemoveMember,
  memberMenuActions,
  showMemberMenu,
  unmuteChannelOf,
} from "./member-menu";
import {
  currentItemMenu,
  dismissItemMenu,
  pickItemMenuAction,
} from "@/components/item-actions-menu";

type AlertButton = { text?: string; style?: string; onPress?: () => void };

function lastAlert() {
  const call = vi.mocked(Alert.alert).mock.calls.at(-1)!;
  return { title: call[0], buttons: (call[2] ?? []) as AlertButton[] };
}

describe("memberMenuActions", () => {
  it("offers Block, then Remove where the API allows it", () => {
    expect(
      memberMenuActions({ canBlock: true, isBlocked: false, canRemove: true }),
    ).toEqual(["block", "remove"]);
  });

  it("offers Time out, or Lift timeout while one runs, before Block (#6006)", () => {
    expect(
      memberMenuActions({
        canTimeOut: true,
        canBlock: true,
        isBlocked: false,
        canRemove: true,
      }),
    ).toEqual(["time-out", "block", "remove"]);
    expect(
      memberMenuActions({
        canTimeOut: true,
        timedOut: true,
        canBlock: true,
        isBlocked: false,
        canRemove: false,
      }),
    ).toEqual(["lift-timeout", "block"]);
  });

  it("offers Unmute in #channel for each channel they're muted in, after Time out (#6334)", () => {
    const mutes = [
      { channelId: "ch-1", channelName: "general", reason: null },
      { channelId: "ch-2", channelName: "random", reason: "spam" },
    ];
    const actions = memberMenuActions({
      canTimeOut: true,
      canMute: true,
      mutes,
      canBlock: true,
      isBlocked: false,
      canRemove: false,
    });
    expect(actions).toEqual([
      "time-out",
      "mute-everywhere",
      "unmute:ch-1",
      "unmute:ch-2",
      "block",
    ]);
    expect(unmuteChannelOf("unmute:ch-2")).toEqual({ channelId: "ch-2" });
    expect(unmuteChannelOf("unmute:everywhere")).toEqual({ channelId: null });
    expect(unmuteChannelOf("block")).toBeNull();
    expect(
      memberMenuActions({
        canMute: false,
        mutes,
        canBlock: false,
        isBlocked: false,
        canRemove: false,
      }),
    ).toEqual([]);

    const onPick = vi.fn();
    showMemberMenu("Alex", actions, onPick, undefined, mutes);
    expect(currentItemMenu()?.actions.map((a) => a.label)).toContain(
      "Unmute in #random",
    );
    dismissItemMenu();
  });

  it("offers Unmute in all channels, and no second Mute in all channels, once muted everywhere (#6334)", () => {
    const mutes = [{ channelId: null, channelName: null, reason: null }];
    const actions = memberMenuActions({
      canMute: true,
      mutes,
      canBlock: false,
      isBlocked: false,
      canRemove: false,
    });
    expect(actions).toEqual(["unmute:everywhere"]);
    showMemberMenu("Alex", actions, vi.fn(), undefined, mutes);
    expect(currentItemMenu()?.actions.map((a) => a.label)).toEqual([
      "Unmute in all channels",
    ]);
    dismissItemMenu();
  });

  it("offers Unblock for a member you blocked", () => {
    expect(
      memberMenuActions({ canBlock: true, isBlocked: true, canRemove: false }),
    ).toEqual(["unblock"]);
  });

  it("holds nothing on your own profile", () => {
    expect(
      memberMenuActions({
        canBlock: false,
        isBlocked: false,
        canRemove: false,
      }),
    ).toEqual([]);
  });
});

describe("showMemberMenu", () => {
  afterEach(() => {
    dismissItemMenu();
    vi.mocked(Alert.alert).mockClear();
  });

  it("lists each action, destructive ones marked, and runs the one tapped", () => {
    const onPick = vi.fn();
    showMemberMenu("Ada", ["unblock", "block", "remove"], onPick);

    const menu = currentItemMenu()!;
    expect(menu.title).toBe("Ada");
    expect(
      menu.actions.map((action) => [action.label, action.destructive]),
    ).toEqual([
      ["Unblock Ada", false],
      ["Block Ada", true],
      ["Remove from chapter", true],
    ]);
    expect(Alert.alert).not.toHaveBeenCalled();
    pickItemMenuAction("Remove from chapter");
    expect(onPick).toHaveBeenCalledWith("remove");
    expect(currentItemMenu()).toBeNull();
  });

  it("picks nothing when it is dismissed", () => {
    const onPick = vi.fn();
    showMemberMenu("Ada", ["block"], onPick);
    dismissItemMenu();
    expect(onPick).not.toHaveBeenCalled();
    expect(currentItemMenu()).toBeNull();
  });

  it("opens nothing with nothing to offer", () => {
    showMemberMenu("Ada", [], vi.fn());
    expect(currentItemMenu()).toBeNull();
    expect(Alert.alert).not.toHaveBeenCalled();
  });
});

describe("confirmRemoveMember", () => {
  it("asks first, and removes only from its destructive button", () => {
    const run = vi.fn();
    confirmRemoveMember({ name: "Ada", run });
    const { title, buttons } = lastAlert();
    expect(title).toBe("Remove Ada from the chapter?");
    expect(run).not.toHaveBeenCalled();
    expect(buttons.map((b) => b.text)).toEqual([
      "Cancel",
      "Remove from chapter",
    ]);
    buttons[1]!.onPress!();
    expect(run).toHaveBeenCalledTimes(1);
  });
});
