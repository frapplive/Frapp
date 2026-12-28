import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScheduledMessage, TaskMentionOption } from "@repo/hooks";
import { recordMentionSuggestions, taskMentionToken } from "@repo/validation";

/**
 * The scheduled line over the phone's box and its list (R15Messages,
 * #4956), web's `scheduled.spec.tsx` case for case in sheets: how many
 * wait and when the next goes, each row's time and words or why it didn't
 * send, and Edit, Send now and Delete from a press on it.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});

const hooks = vi.hoisted(() => ({
  rows: [] as ScheduledMessage[],
  sendNow: vi.fn(),
  remove: vi.fn(),
  update: vi.fn(),
  threadRootId: undefined as string | null | undefined,
  /** The chapter's names have loaded. */
  named: true,
  /** The one task the `+` list offers, or none with it off. */
  task: null as TaskMentionOption | null,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useNowDate: () => new Date(),
  useRecordMentionsOn: () => ({
    tasks: hooks.task !== null,
    events: false,
    documents: false,
    any: hooks.task !== null,
  }),
  useRecordMentionOptions: (query: string | null, now: Date) => ({
    options:
      query === null || !hooks.task
        ? []
        : recordMentionSuggestions(
            { tasks: [hooks.task], events: [], documents: [] },
            query,
            now,
          ),
    isLoading: false,
  }),
  useRefreshTaskMentionsAfterSend: () => () => undefined,
}));

vi.mock("@repo/hooks/use-scheduled-messages", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useScheduledMessages: (_channel: string, threadRootId?: string | null) => {
    hooks.threadRootId = threadRootId;
    return { data: hooks.rows };
  },
  useSendScheduledMessageNow: () => ({
    mutate: hooks.sendNow,
    isPending: false,
  }),
  useDeleteScheduledMessage: () => ({ mutate: hooks.remove, isPending: false }),
  useUpdateScheduledMessage: () => ({ mutate: hooks.update, isPending: false }),
}));

vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRecordMentionLabelFor: () => () => "+Task",
}));

const ROLE_ID = "6f1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e0f";
const TASK_ID = "11111111-1111-4111-8111-111111111111";

vi.mock("@/frapp/chat/composer-mentions", () => ({
  useComposerMentions: () => ({
    members: hooks.named
      ? [{ user_id: "u3", display_name: "Maya Kim", avatar_url: null }]
      : [],
    roles: hooks.named
      ? [
          {
            role_id: ROLE_ID,
            name: "Cabinet",
            kind: "role",
            mentionable: true,
            member_count: 6,
          },
        ]
      : [],
    spacedNames: ["Maya Kim"],
    titleOf: () => null,
    avatarFor: () => null,
    avatarTintFor: () => ({ fill: "#333", text: "#eee" }),
  }),
}));

const toast = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));

import { View } from "react-native";
import { color } from "@repo/theme/phone";
import { CONTROL_WORDS } from "@repo/validation";
import { SCHEDULE_COPY } from "@repo/hooks/scheduled-message-times";
import { Scheduled } from "@/frapp/chat/scheduled";
import { DateField } from "@repo/ui/phone/date-field";
import { TimeField } from "@repo/ui/phone/time-field";
import { FrappUi } from "@/frapp/ui/provider";
import { Row } from "@repo/ui/phone/row";
import { flatStyle } from "@/test/flat-style";
import { drawnText, screenText } from "@/test/screen-text";

function row(over: Partial<ScheduledMessage>): ScheduledMessage {
  return {
    id: "s1",
    channel_id: "c1",
    content: "dues close friday",
    mention_picks: null,
    attachments: [],
    reply_to_id: null,
    thread_root_id: null,
    send_at: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
    status: "pending",
    failure_reason: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...over,
  };
}

let tree: ReactTestRenderer | undefined;
const draw = async (threadRootId: string | null = null) => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <Scheduled channelId="c1" threadRootId={threadRootId}>
          {(line) => line}
        </Scheduled>
      </FrappUi>,
    );
  });
};
const flipFoot = () =>
  act(async () =>
    tree!.update(
      <FrappUi>
        <Scheduled channelId="c1" threadRootId={null}>
          {(line) => <View>{line}</View>}
        </Scheduled>
      </FrappUi>,
    ),
  );
const pressables = (label: string) =>
  tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );
const press = async (label: string) => {
  const found = pressables(label);
  expect(found.length).toBeGreaterThan(0);
  await act(async () => found[found.length - 1]!.props.onPress());
};
const line = () =>
  tree!.root.findAll((node) => node.props.testID === "scheduled-line")[0];
const rows = () => tree!.root.findAllByType(Row);
const pressRow = (index: number) =>
  act(async () =>
    rows()
      [index]!.find((node) => (node.type as unknown) === "Pressable")
      .props.onPress({ nativeEvent: { pageX: 100, pageY: 300 } }),
  );
const openRow = async (index: number) => {
  await act(async () => line()!.props.onPress());
  await pressRow(index);
};
const menuRows = () =>
  tree!.root
    .findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "menuitem",
    )
    .map((node) => node.props.accessibilityLabel as string);

beforeEach(() => {
  hooks.rows = [];
  hooks.named = true;
  hooks.task = null;
  hooks.sendNow.mockReset();
  hooks.remove.mockReset();
  hooks.update.mockReset();
  toast.mockReset();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("the scheduled line and its list on the phone", () => {
  it("draws nothing while nothing is scheduled", async () => {
    await draw();
    expect(line()).toBeUndefined();
  });

  it("counts what waits and how many didn't send, and lists them soonest first", async () => {
    hooks.rows = [
      row({
        id: "late",
        content: "composites in one hour",
        send_at: new Date(Date.now() + 48 * 60 * 60_000).toISOString(),
      }),
      row({
        id: "failed",
        content: "house meeting moved to 8",
        status: "failed",
        failure_reason: "send_failed",
        send_at: new Date(Date.now() - 60 * 60_000).toISOString(),
      }),
    ];
    await draw();
    expect(line()!.props.accessibilityLabel).toMatch(
      /^2 scheduled messages · next .*, 1 not sent$/,
    );
    // What is red is a mark, not small words on the bar's glass.
    expect(
      line()!.findAll(
        (node) =>
          node.props.name === "problem" && node.props.tint === color.bad,
      ),
    ).not.toHaveLength(0);
    expect(
      line()!.findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          flatStyle(node.props.style).color === color.bad,
      ),
    ).toHaveLength(0);
    await act(async () => line()!.props.onPress());
    const text = screenText(tree!);
    expect(text).toContain(SCHEDULE_COPY.list);
    expect(text).toContain(SCHEDULE_COPY.listNote);
    expect(rows().map((found) => found.props.metaTone)).toEqual([
      "bad",
      "muted",
    ]);
    expect(rows()[1]!.props.meta).toBe("composites in one hour");
  });

  it("reads only a thread's own, above its reply box", async () => {
    await draw("root1");
    expect(hooks.threadRootId).toBe("root1");
  });

  it("offers Edit, Send now and Delete on a press, and no Send now on one that didn't send", async () => {
    hooks.rows = [
      row({ id: "a" }),
      row({
        id: "b",
        status: "failed",
        send_at: new Date(Date.now() + 4 * 60 * 60_000).toISOString(),
      }),
    ];
    await draw();
    await openRow(0);
    expect(menuRows()).toEqual([
      SCHEDULE_COPY.edit,
      SCHEDULE_COPY.sendNow,
      SCHEDULE_COPY.delete,
    ]);
    await press(CONTROL_WORDS.close);
    await pressRow(1);
    expect(menuRows()).toEqual([SCHEDULE_COPY.edit, SCHEDULE_COPY.delete]);
  });

  it("sends now, says so, and says in an error toast why one didn't", async () => {
    hooks.rows = [row({ id: "a" })];
    hooks.sendNow.mockImplementationOnce(
      (_id: string, options: { onSuccess: () => void }) => options.onSuccess(),
    );
    await draw();
    await openRow(0);
    await press(SCHEDULE_COPY.sendNow);
    expect(hooks.sendNow).toHaveBeenCalledWith("a", expect.anything());
    expect(toast).toHaveBeenCalledWith({ line: SCHEDULE_COPY.sent });

    hooks.sendNow.mockImplementationOnce(
      (_id: string, options: { onError: (error: Error) => void }) =>
        options.onError(new Error("refused")),
    );
    await pressRow(0);
    await press(SCHEDULE_COPY.sendNow);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: `${SCHEDULE_COPY.couldntSend}.`,
      }),
    );
  });

  it("asks before it deletes, then deletes", async () => {
    hooks.rows = [row({ id: "a" })];
    await draw();
    await openRow(0);
    await press(SCHEDULE_COPY.delete);
    expect(screenText(tree!)).toContain(SCHEDULE_COPY.deleteTitle);
    expect(hooks.remove).not.toHaveBeenCalled();
    await press(SCHEDULE_COPY.delete);
    expect(hooks.remove).toHaveBeenCalledWith("a", expect.anything());
  });

  it("edits the words with a role picked by its id, keeping the time it had", async () => {
    hooks.rows = [row({ id: "a", content: "dues close friday" })];
    await draw();
    await openRow(0);
    await press(SCHEDULE_COPY.edit);
    expect(screenText(tree!)).toContain(SCHEDULE_COPY.editTitle);
    const field = () =>
      tree!.root.find(
        (node) =>
          (node.type as unknown) === "TextInput" &&
          node.props.accessibilityLabel === SCHEDULE_COPY.message,
      );
    await act(async () => field().props.onFocus?.({}));
    await act(async () => field().props.onChangeText("dues close friday @cab"));
    const role = tree!.root.find(
      (node) =>
        node.props.testID === `mention-row-role-${ROLE_ID}` &&
        (node.type as unknown) === "Pressable",
    );
    await act(async () => role.props.onPress());
    // The picked role is drawn as its chip: the field's words are runs then.
    expect(drawnText(field())).toBe("dues close friday @Cabinet ");
    expect(
      field().findAll((node) => node.props.testID === "composer-chip"),
    ).not.toHaveLength(0);
    await press(SCHEDULE_COPY.save);
    expect(hooks.update).toHaveBeenCalledWith(
      {
        id: "a",
        content: "dues close friday @Cabinet ",
        mentionPicks: [],
        rolePicks: [{ kind: "role", id: ROLE_ID, label: "Cabinet" }],
      },
      expect.anything(),
    );
  });

  it("keeps an edit being written when the box under it gives way to a timeout", async () => {
    hooks.rows = [row({ id: "a", content: "dues close friday" })];
    await draw();
    await openRow(0);
    await press(SCHEDULE_COPY.edit);
    const field = () =>
      tree!.root.find(
        (node) =>
          (node.type as unknown) === "TextInput" &&
          node.props.accessibilityLabel === SCHEDULE_COPY.message,
      );
    await act(async () => field().props.onChangeText("dues close sunday"));
    await flipFoot();
    expect(field().props.value).toBe("dues close sunday");
  });

  it("keeps a link picked before the chapter's names come in (#8791)", async () => {
    hooks.named = false;
    hooks.task = {
      id: TASK_ID,
      title: "Ride list",
      done: false,
      due_date: null,
      due_at: null,
      status: "TODO",
      assignee_id: null,
      assignee_name: null,
    };
    hooks.rows = [row({ id: "a", content: "see" })];
    await draw();
    await openRow(0);
    await press(SCHEDULE_COPY.edit);
    const field = () =>
      tree!.root.find(
        (node) =>
          (node.type as unknown) === "TextInput" &&
          node.props.accessibilityLabel === SCHEDULE_COPY.message,
      );
    await act(async () => field().props.onFocus?.({}));
    await act(async () => field().props.onChangeText("see +ri"));
    const link = tree!.root.find(
      (node) =>
        node.props.testID === `mention-row-task-${TASK_ID}` &&
        (node.type as unknown) === "Pressable",
    );
    await act(async () => link.props.onPress());
    hooks.named = true;
    // Typing on draws the edit again, now with the names.
    await act(async () => field().props.onChangeText("see +Ride list "));
    await press(SCHEDULE_COPY.save);
    expect(hooks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        content: `see ${taskMentionToken(TASK_ID)} `,
      }),
      expect.anything(),
    );
  });

  it("says in an error toast that an edit didn't save, and keeps it open", async () => {
    hooks.rows = [row({ id: "a", content: "dues close friday" })];
    hooks.update.mockImplementationOnce(
      (_input: unknown, options: { onError: (error: unknown) => void }) =>
        options.onError(new TypeError("Failed to fetch")),
    );
    await draw();
    await openRow(0);
    await press(SCHEDULE_COPY.edit);
    const field = tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === SCHEDULE_COPY.message,
    );
    await act(async () => field.props.onChangeText("dues close at six"));
    await press(SCHEDULE_COPY.save);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining(`${SCHEDULE_COPY.couldntSave}. `),
        retry: expect.any(Function),
      }),
    );
    expect(screenText(tree!)).toContain(SCHEDULE_COPY.editTitle);
  });

  it("draws the people it already picked as chips when its edit opens (#8369)", async () => {
    hooks.rows = [
      row({
        id: "a",
        content: "@Jordan Ellis dues close friday",
        mention_picks: [{ user_id: "u-jordan", label: "Jordan Ellis" }],
      }),
    ];
    await draw();
    await openRow(0);
    await press(SCHEDULE_COPY.edit);
    const field = tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === SCHEDULE_COPY.message,
    );
    expect(drawnText(field)).toBe("@Jordan Ellis dues close friday");
    expect(
      field
        .findAll((node) => node.props.testID === "composer-chip")
        .map((node) => drawnText(node)),
    ).toContain("@Jordan Ellis");
  });

  it("opens one that didn't send with its time empty, which sends it as it is saved", async () => {
    hooks.rows = [row({ id: "a", status: "failed" })];
    await draw();
    await openRow(0);
    await press(SCHEDULE_COPY.edit);
    expect(tree!.root.findByType(DateField).props.value).toBeNull();
    expect(tree!.root.findByType(TimeField).props.value).toBeNull();
    expect(screenText(tree!)).toContain(SCHEDULE_COPY.sendAtOnce);
    await press(SCHEDULE_COPY.save);
    expect(hooks.update).toHaveBeenCalledWith({ id: "a" }, expect.anything());
  });
});
