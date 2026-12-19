import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BLOCK_CONFIRM_LABEL,
  BLOCK_FAILURE_BODY,
  BLOCK_NOT_A_MEMBER_BODY,
} from "@repo/chat-core/block-copy";
import { CHAT_MUTE_COPY } from "@repo/chat-core/chat-mute";
import { CHAT_TIMEOUT_COPY } from "@repo/chat-core/chat-timeout";

const state = vi.hoisted(() => ({
  member: undefined as Record<string, unknown> | undefined,
  timeOut: vi.fn<(input: unknown) => Promise<undefined>>(async () => undefined),
  lift: vi.fn<(input: unknown) => Promise<undefined>>(async () => undefined),
  mute: vi.fn<(input: unknown) => Promise<undefined>>(async () => undefined),
  unmute: vi.fn<(input: unknown) => Promise<undefined>>(async () => undefined),
  block: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ui/toast")>()),
  toast: state.toast,
}));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/frapp/ui/toast")>()),
  toast: state.toast,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useMemberByUserId: () => ({ data: state.member }),
  useNowDate: () => new Date("2026-12-10T12:00:00Z"),
  useTimeOutMember: () => ({ isPending: false, mutateAsync: state.timeOut }),
  useLiftChatTimeout: () => ({ isPending: false, mutateAsync: state.lift }),
  useMuteMember: () => ({ isPending: false, mutateAsync: state.mute }),
  useUnmuteMember: () => ({ isPending: false, mutateAsync: state.unmute }),
  useBlockMember: () => ({ isPending: false, mutate: state.block }),
}));

import {
  BlockDialog,
  MuteSheet,
  TimeOutSheet,
} from "@/frapp/chat/moderation-sheets";
import { FrappUi } from "@/frapp/ui/provider";
import { Sheet } from "@/frapp/ui/sheet";
import { screenText } from "@/test/screen-text";

const SAM = { userId: "sam", name: "Sam" };
const ACTIVE_UNTIL = "2026-12-10T13:00:00Z";

let tree: ReactTestRenderer | undefined;

async function draw(node: React.ReactElement) {
  await act(async () => {
    tree = create(<FrappUi>{node}</FrappUi>);
  });
  return tree!;
}

function pressable(label: string) {
  return tree!.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );
}

beforeEach(() => {
  state.member = {
    id: "mem-sam",
    viewer_can_timeout: true,
    viewer_can_mute: true,
  };
  state.timeOut.mockReset().mockResolvedValue(undefined);
  state.lift.mockReset().mockResolvedValue(undefined);
  state.mute.mockReset().mockResolvedValue(undefined);
  state.unmute.mockReset().mockResolvedValue(undefined);
  state.block.mockReset();
  state.toast.mockReset();
});

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("TimeOutSheet", () => {
  it("times them out for the length picked, with the reason", async () => {
    const onClose = vi.fn();
    await draw(<TimeOutSheet target={SAM} onClose={onClose} />);

    await act(async () => pressable("1 day").props.onPress());
    const input = tree!.root.findByType("TextInput" as never);
    await act(async () => input.props.onChangeText("Spamming"));
    await act(async () => pressable(CHAT_TIMEOUT_COPY.commit).props.onPress());

    expect(state.timeOut).toHaveBeenCalledWith({
      memberId: "mem-sam",
      duration: "1d",
      reason: "Spamming",
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(state.toast).toHaveBeenCalledWith({
      line: CHAT_TIMEOUT_COPY.done("Sam"),
      track: "moderation-sheets: line",
    });
  });

  it("tracks changed as duration or reason moves off the defaults", async () => {
    await draw(<TimeOutSheet target={SAM} onClose={vi.fn()} />);
    expect(tree!.root.findByType(Sheet).props.changed).toBe(false);

    await act(async () => pressable("1 day").props.onPress());
    expect(tree!.root.findByType(Sheet).props.changed).toBe(true);

    await act(async () => pressable("1 hour").props.onPress());
    expect(tree!.root.findByType(Sheet).props.changed).toBe(false);

    const input = tree!.root.findByType("TextInput" as never);
    await act(async () => input.props.onChangeText("Spamming"));
    expect(tree!.root.findByType(Sheet).props.changed).toBe(true);

    await act(async () => {
      tree!.update(
        <FrappUi>
          <TimeOutSheet
            target={{ userId: "alex", name: "Alex" }}
            onClose={vi.fn()}
          />
        </FrappUi>,
      );
    });
    expect(tree!.root.findByType(Sheet).props.changed).toBe(false);
  });

  it("lifts an active timeout when allowed", async () => {
    const onClose = vi.fn();
    state.member = {
      id: "mem-sam",
      viewer_can_timeout: true,
      chat_timeout_until: ACTIVE_UNTIL,
      chat_timeout_reason: "Spamming",
    };
    await draw(<TimeOutSheet target={SAM} onClose={onClose} />);

    expect(screenText(tree!)).toContain("Spamming");
    await act(async () => pressable(CHAT_TIMEOUT_COPY.lift).props.onPress());

    expect(state.lift).toHaveBeenCalledWith({ memberId: "mem-sam" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(state.toast).toHaveBeenCalledWith({
      line: CHAT_TIMEOUT_COPY.lifted("Sam"),
      track: "moderation-sheets: line",
    });
  });

  it("keeps the sheet open and shows the server error on failure", async () => {
    const onClose = vi.fn();
    state.timeOut.mockRejectedValueOnce({ status: 403, message: "Rank too high" });
    await draw(<TimeOutSheet target={SAM} onClose={onClose} />);

    await act(async () => pressable(CHAT_TIMEOUT_COPY.commit).props.onPress());

    expect(onClose).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Rank too high");
  });

  it("shows the out-of-reach alert, hides duration and reason, and sends nothing when viewer_can_timeout is false", async () => {
    state.member = {
      id: "mem-sam",
      viewer_can_timeout: false,
    };
    await draw(<TimeOutSheet target={SAM} onClose={vi.fn()} />);

    const text = screenText(tree!);
    expect(text).toContain(CHAT_TIMEOUT_COPY.outOfReach);
    expect(text).not.toContain(CHAT_TIMEOUT_COPY.duration);
    expect(text).not.toContain(CHAT_TIMEOUT_COPY.reason);
    expect(tree!.root.findAllByType("TextInput" as never)).toHaveLength(0);
    expect(tree!.root.findByType(Sheet).props.commit?.unmet).toBe(
      CHAT_TIMEOUT_COPY.outOfReachWord,
    );

    await act(async () => pressable(CHAT_TIMEOUT_COPY.commit).props.onPress());
    expect(state.timeOut).not.toHaveBeenCalled();
  });
});

describe("MuteSheet", () => {
  it("opens from a message with the #channel option and switches to all channels", async () => {
    const target = { ...SAM, channel: { id: "c1", name: "general" } };
    await draw(<MuteSheet target={target} onClose={vi.fn()} />);

    expect(pressable("#general")).toBeDefined();
    expect(tree!.root.findByType(Sheet).props.changed).toBe(false);

    await act(async () => pressable(CHAT_MUTE_COPY.commit).props.onPress());
    expect(state.mute).toHaveBeenLastCalledWith({
      memberId: "mem-sam",
      channelId: "c1",
      reason: "",
    });

    await act(async () => pressable(CHAT_MUTE_COPY.everywhere).props.onPress());
    expect(tree!.root.findByType(Sheet).props.changed).toBe(true);
    await act(async () => pressable(CHAT_MUTE_COPY.commit).props.onPress());
    expect(state.mute).toHaveBeenLastCalledWith({
      memberId: "mem-sam",
      channelId: null,
      reason: "",
    });
  });

  it("mutes everywhere with no scope picker and clean changed state when opened from a profile", async () => {
    const target = { ...SAM, channel: null };
    await draw(<MuteSheet target={target} onClose={vi.fn()} />);

    expect(screenText(tree!)).toContain(CHAT_MUTE_COPY.title("Sam", null));
    expect(tree!.root.findByType(Sheet).props.changed).toBe(false);

    const input = tree!.root.findByType("TextInput" as never);
    await act(async () => input.props.onChangeText("Flood"));
    expect(tree!.root.findByType(Sheet).props.changed).toBe(true);

    await act(async () => pressable(CHAT_MUTE_COPY.commit).props.onPress());
    expect(state.mute).toHaveBeenCalledWith({
      memberId: "mem-sam",
      channelId: null,
      reason: "Flood",
    });
  });

  it("shows active mute and unmutes when allowed", async () => {
    const onClose = vi.fn();
    state.member = {
      id: "mem-sam",
      viewer_can_mute: true,
      chat_mutes: [{ channel_id: "c1", reason: "Flood" }],
    };
    const target = { ...SAM, channel: { id: "c1", name: "general" } };
    await draw(<MuteSheet target={target} onClose={onClose} />);

    expect(screenText(tree!)).toContain(
      CHAT_MUTE_COPY.mutedIn("general", "Flood"),
    );
    await act(async () =>
      pressable(CHAT_MUTE_COPY.unmute("general")).props.onPress(),
    );
    expect(state.unmute).toHaveBeenCalledWith({
      memberId: "mem-sam",
      channelId: "c1",
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps the sheet open and shows the server error on mute failure", async () => {
    const onClose = vi.fn();
    state.mute.mockRejectedValueOnce({ status: 403, message: "Rank too high" });
    const target = { ...SAM, channel: { id: "c1", name: "general" } };
    await draw(<MuteSheet target={target} onClose={onClose} />);

    await act(async () => pressable(CHAT_MUTE_COPY.commit).props.onPress());

    expect(onClose).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Rank too high");
  });

  it("shows the out-of-reach alert, hides scope and reason, and sends nothing when viewer_can_mute is false", async () => {
    state.member = {
      id: "mem-sam",
      viewer_can_mute: false,
    };
    const target = { ...SAM, channel: { id: "c1", name: "general" } };
    await draw(<MuteSheet target={target} onClose={vi.fn()} />);

    const text = screenText(tree!);
    expect(text).toContain(CHAT_MUTE_COPY.outOfReach);
    expect(text).not.toContain(CHAT_MUTE_COPY.where);
    expect(text).not.toContain(CHAT_MUTE_COPY.everywhere);
    expect(text).not.toContain(CHAT_MUTE_COPY.reason);
    expect(tree!.root.findAllByType("TextInput" as never)).toHaveLength(0);
    expect(tree!.root.findByType(Sheet).props.commit?.unmet).toBe(
      CHAT_MUTE_COPY.outOfReachWord,
    );

    await act(async () => pressable(CHAT_MUTE_COPY.commit).props.onPress());
    expect(state.mute).not.toHaveBeenCalled();
  });
});

describe("BlockDialog", () => {
  it("shows 'in Settings' copy and mentions the directory only when listed", async () => {
    const onClose = vi.fn();
    await draw(
      <BlockDialog
        target={{ ...SAM, inDirectory: true }}
        onClose={onClose}
      />,
    );
    expect(screenText(tree!)).toContain("in Settings");
    expect(screenText(tree!)).toContain("stay in the directory");

    await act(async () => {
      tree!.update(
        <FrappUi>
          <BlockDialog
            target={{ ...SAM, inDirectory: false }}
            onClose={onClose}
          />
        </FrappUi>,
      );
    });
    expect(screenText(tree!)).toContain("in Settings");
    expect(screenText(tree!)).not.toContain("stay in the directory");

    await act(async () => pressable(BLOCK_CONFIRM_LABEL).props.onPress());
    expect(state.block).toHaveBeenCalledWith("sam", expect.anything());
  });

  it("handles not-a-member with and without onNotAMember and shows generic failure on other errors", async () => {
    state.block.mockImplementation(
      (_id: string, opts: { onError: (error: unknown) => void }) =>
        opts.onError({ status: 404, message: "Member not found" }),
    );
    const onClose = vi.fn();
    const onNotAMember = vi.fn();
    await draw(
      <BlockDialog
        target={{ ...SAM, inDirectory: true }}
        onClose={onClose}
        onNotAMember={onNotAMember}
      />,
    );
    await act(async () => pressable(BLOCK_CONFIRM_LABEL).props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onNotAMember).toHaveBeenCalledWith("sam");
    expect(String(state.toast.mock.calls[0]?.[0]?.line)).toContain(
      BLOCK_NOT_A_MEMBER_BODY,
    );

    // Not-a-member path when onNotAMember is omitted (mobile allows omitting it).
    state.toast.mockReset();
    onClose.mockReset();
    await act(async () => {
      tree!.update(
        <FrappUi>
          <BlockDialog
            target={{ ...SAM, inDirectory: true }}
            onClose={onClose}
          />
        </FrappUi>,
      );
    });
    await act(async () => pressable(BLOCK_CONFIRM_LABEL).props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(String(state.toast.mock.calls[0]?.[0]?.line)).toContain(
      BLOCK_NOT_A_MEMBER_BODY,
    );

    state.block.mockImplementation(
      (_id: string, opts: { onError: (error: unknown) => void }) =>
        opts.onError({ status: 500, message: "Down" }),
    );
    state.toast.mockReset();
    await act(async () => pressable(BLOCK_CONFIRM_LABEL).props.onPress());
    expect(String(state.toast.mock.calls[0]?.[0]?.line)).toContain(
      BLOCK_FAILURE_BODY,
    );
  });
});
