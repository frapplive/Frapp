import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  REPORT_DETAILS_LABEL,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
} from "@repo/chat-core/report-copy";

/** Report a message: one reason, and the box that says what it is (#8887). */
const mutate = vi.hoisted(() => vi.fn());
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
  useReportMessage: () => ({ mutate, isPending: false }),
}));

import { ReportSheet } from "@/frapp/chat/report-sheet";
import { FrappUi } from "@/frapp/ui/provider";

let tree: ReactTestRenderer | null = null;
beforeEach(() => mutate.mockReset());
afterEach(() => act(() => tree?.unmount()));

const pressable = (label: string) =>
  tree!.root.findAll(
    (node) =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === "function",
  )[0]!;

it("sends the reason picked and what was typed in the named box", async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <ReportSheet messageId="m1" onClose={vi.fn()} />
      </FrappUi>,
    );
  });
  const [first] = REPORT_REASON_OPTIONS;
  await act(async () => pressable(first!.label).props.onPress());
  const box = tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "TextInput" &&
      node.props.accessibilityLabel === REPORT_DETAILS_LABEL,
  );
  expect(box).toHaveLength(1);
  await act(async () => box[0]!.props.onChangeText("Spam link"));
  await act(async () => pressable(REPORT_SEND_LABEL).props.onPress());
  expect(mutate).toHaveBeenCalledWith(
    { messageId: "m1", reason: first!.reason, details: "Spam link" },
    expect.anything(),
  );
});
