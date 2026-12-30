import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BETWEEN_WORDS, toastLine } from "@repo/validation";
import { screenText } from "@/test/screen-text";
import {
  REPORT_ALREADY_TITLE,
  REPORT_CONVERSATION_ALREADY_BODY,
  REPORT_DETAILS_LABEL,
  REPORT_REASON_OPTIONS,
  REPORT_SEND_LABEL,
  REPORT_SENT_TITLE,
} from "@repo/chat-core/report-copy";

/** Report a message: one reason, and the box that says what it is (#8887). */
const mutate = vi.hoisted(() => vi.fn());
const reportConversation = vi.hoisted(() => vi.fn());
const out = vi.hoisted(() => ({ pending: false }));
const said = vi.hoisted(() => ({ toast: vi.fn(), errorToast: vi.fn() }));
vi.mock("@repo/ui/phone/toast", () => said);
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
  useReportMessage: () => ({ mutate, isPending: out.pending }),
  useReportOutside: () => ({
    mutate: reportConversation,
    isPending: false,
  }),
}));

import { ReportOutsideSheet, ReportSheet } from "@/frapp/chat/report-sheet";
import { FrappUi } from "@/frapp/ui/provider";

let tree: ReactTestRenderer | null = null;
beforeEach(() => {
  vi.clearAllMocks();
  out.pending = false;
});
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

it("can't be left while the report is out", async () => {
  const onClose = vi.fn();
  const sheet = () => (
    <FrappUi>
      <ReportSheet messageId="m1" onClose={onClose} />
    </FrappUi>
  );
  out.pending = true;
  await act(async () => {
    tree = create(sheet());
  });
  await act(async () => pressable("Cancel").props.onPress());
  expect(onClose).not.toHaveBeenCalled();

  out.pending = false;
  await act(async () => tree!.update(sheet()));
  await act(async () => pressable("Cancel").props.onPress());
  expect(onClose).toHaveBeenCalledOnce();
});

it("reports a conversation to Frapp, and says what Frapp gets", async () => {
  const onClose = vi.fn();
  await act(async () => {
    tree = create(
      <FrappUi>
        <ReportOutsideSheet of={{ channelId: "sdm" }} onClose={onClose} />
      </FrappUi>,
    );
  });
  expect(screenText(tree!)).toContain(BETWEEN_WORDS.reportLine);
  const [first] = REPORT_REASON_OPTIONS;
  await act(async () => pressable(first!.label).props.onPress());
  await act(async () => pressable(REPORT_SEND_LABEL).props.onPress());
  const [input, handlers] = reportConversation.mock.calls[0]!;
  expect(input).toEqual({
    of: { channelId: "sdm" },
    reason: first!.reason,
    details: "",
  });

  await act(async () => handlers.onError(new Error("down")));
  expect(said.errorToast).toHaveBeenCalledOnce();
  // What was picked is still there to send again.
  expect(onClose).not.toHaveBeenCalled();

  await act(async () => handlers.onSuccess({ alreadyReported: false }));
  expect(said.toast.mock.lastCall![0].line).toBe(
    toastLine(REPORT_SENT_TITLE, BETWEEN_WORDS.reportSent),
  );
  expect(onClose).toHaveBeenCalledOnce();
  await act(async () => handlers.onSuccess({ alreadyReported: true }));
  expect(said.toast.mock.lastCall![0].line).toBe(
    toastLine(REPORT_ALREADY_TITLE, REPORT_CONVERSATION_ALREADY_BODY),
  );
});

it("reports a request with what goes with it, and says once it went", async () => {
  const onSent = vi.fn();
  reportConversation.mockReset();
  await act(async () => {
    tree = create(
      <FrappUi>
        <ReportOutsideSheet
          of={{ requestId: "q-1" }}
          onClose={vi.fn()}
          onSent={onSent}
        />
      </FrappUi>,
    );
  });
  expect(screenText(tree!)).toContain(BETWEEN_WORDS.reportRequestLine);
  const [first] = REPORT_REASON_OPTIONS;
  await act(async () => pressable(first!.label).props.onPress());
  await act(async () => pressable(REPORT_SEND_LABEL).props.onPress());
  const [input, handlers] = reportConversation.mock.calls[0]!;
  expect(input).toMatchObject({ of: { requestId: "q-1" } });
  await act(async () => handlers.onSuccess({ alreadyReported: false }));
  expect(onSent).toHaveBeenCalledOnce();
});
