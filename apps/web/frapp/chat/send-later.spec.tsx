import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCallback, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import { SCHEDULE_COPY, type ComposerSendLater } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  COMPOSER_WORDS,
  NO_DRAFT_PICKS,
  type DraftPicks,
} from "@repo/validation";
import { Composer } from "./composer";
import type { ComposerMentions } from "./mention-list";
import { resetStagedFilesForTests } from "./staged-files";

/**
 * Send later in the new look (R15Messages, #4956): a clock beside Send once
 * there is something to send, its three ready times and a day and time of
 * the member's own, and today's rules for what can't be scheduled and what
 * comes back when it fails.
 */
const { taskLabelForStub, refreshTaskMentionsStub, toast } = vi.hoisted(() => ({
  taskLabelForStub: () => "+Task",
  refreshTaskMentionsStub: () => undefined,
  toast: vi.fn(),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useGifAvailability: () => ({ available: false, provider: "" }),
  useRecordMentionsOn: () => ({
    tasks: false,
    events: false,
    documents: false,
    any: false,
  }),
  useRecordMentionOptions: () => ({ options: [], isLoading: false }),
  useRequestChatUploadUrls: () => ({
    mutateAsync: async () => ({
      tickets: [
        {
          upload_url: "https://storage.test/put/1",
          storage_path: "chat/c1/1.png",
        },
      ],
    }),
  }),
  useUploadSignedUrl: () => ({ mutateAsync: async () => undefined }),
}));
// An edit's `+` links read as the label a pick writes (#6990).
vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRecordMentionLabelFor: () => taskLabelForStub,
}));
// What went out, for the tasks it links (#7062).
vi.mock("@repo/hooks/task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => refreshTaskMentionsStub,
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));

beforeEach(() => {
  toast.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:picked");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  resetStagedFilesForTests();
});

const ROLE_ID = "6f1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e0f";

const MENTIONS: ComposerMentions = {
  members: [{ user_id: "u3", display_name: "Maya Kim", avatar_url: null }],
  roles: [
    {
      role_id: ROLE_ID,
      name: "Cabinet",
      kind: "role",
      mentionable: true,
      member_count: 6,
    },
  ],
  spacedNames: ["Maya Kim"],
  titleOf: () => null,
  avatarFor: () => null,
  avatarTintFor: () => ({ fill: "#333", text: "#eee" }) as never,
};

/**
 * The draft and its picks kept the way the screens keep them
 * (`useChannelDraft`, the thread pane's `keepDraft`): emptying the words
 * spends their picks, so a schedule that clears the box loses them unless
 * it puts them back itself.
 */
function Harness({
  sendLater,
  target = null,
  onCancelTarget = () => undefined,
  onSend = vi.fn(),
  uploadTo = null,
}: {
  sendLater: ComposerSendLater;
  target?: ComposerTarget | null;
  onCancelTarget?: () => void;
  onSend?: (...args: unknown[]) => void;
  uploadTo?: string | null;
}) {
  const [{ text, picks }, setKept] = useState<{
    text: string;
    picks: DraftPicks;
  }>({ text: "", picks: NO_DRAFT_PICKS });
  const keep = useCallback(
    (change: { text?: string; picks?: DraftPicks }) =>
      setKept((was) => {
        const next = { ...was, ...change };
        return next.text ? next : { text: "", picks: NO_DRAFT_PICKS };
      }),
    [],
  );
  return (
    <Composer
      placeholder="Message # general"
      draft={text}
      onDraftChange={(next) => keep({ text: next })}
      draftPicks={picks}
      onDraftPicksChange={(next) => keep({ picks: next })}
      target={target}
      onCancelTarget={onCancelTarget}
      onSend={onSend}
      onSaveEdit={vi.fn(async () => undefined)}
      onTyping={() => undefined}
      mentions={MENTIONS}
      sendLater={sendLater}
      uploadTo={uploadTo}
    />
  );
}

/** A schedule that answers when the test says. */
function heldSchedule() {
  let settle: { ok: () => void; fail: (error: Error) => void } = {
    ok: () => undefined,
    fail: () => undefined,
  };
  const schedule = vi.fn<ComposerSendLater["schedule"]>(
    () =>
      new Promise<void>((resolve, reject) => {
        settle = { ok: resolve, fail: reject };
      }),
  );
  return { schedule, settle: () => settle };
}

const field = () => screen.getByRole("textbox");
const clock = () =>
  screen.queryByRole("button", { name: SCHEDULE_COPY.sendLater });
const send = () => screen.getByRole("button", { name: COMPOSER_WORDS.send });
const inAnHour = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(clock()!);
  await user.click(
    screen.getByRole("menuitem", { name: SCHEDULE_COPY.inAnHour }),
  );
};

describe("Send later (R15Messages)", () => {
  it("shows the clock only once there is something to send, and never while editing", async () => {
    const user = userEvent.setup();
    const sendLater = { offline: false, schedule: vi.fn() };
    const view = render(<Harness sendLater={sendLater} />);
    expect(clock()).not.toBeInTheDocument();
    await user.type(field(), "dues close friday");
    expect(clock()).toBeInTheDocument();
    view.rerender(
      <Harness
        sendLater={sendLater}
        target={{ kind: "edit", messageId: "m1", text: "old words" }}
      />,
    );
    expect(clock()).not.toBeInTheDocument();
  });

  it("schedules the words and the people and roles picked in an hour, and empties the box", async () => {
    const user = userEvent.setup();
    const schedule = vi.fn(async () => undefined);
    render(<Harness sendLater={{ offline: false, schedule }} />);
    await user.type(field(), "@maya{Tab}and @cab{Tab}bring chairs");
    const before = Date.now();
    await user.click(clock()!);
    // The menu reads the clock when it opens, a moment after `before`.
    const opened = Date.now();
    const items = screen.getAllByRole("menuitem").map((row) => row.textContent);
    expect(items[0]).toBe(SCHEDULE_COPY.inAnHour);
    expect(items[items.length - 1]).toBe(SCHEDULE_COPY.pickDayAndTime);
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.inAnHour }),
    );
    await waitFor(() => expect(schedule).toHaveBeenCalledTimes(1));
    const sent = (schedule.mock.calls[0] as unknown[])[0] as {
      text: string;
      at: Date;
      mentionPicks: unknown[];
      rolePicks: unknown[];
      replyToId: string | null;
    };
    expect(sent.text).toBe("@Maya Kim and @Cabinet bring chairs");
    expect(sent.mentionPicks).toEqual([{ user_id: "u3", label: "Maya Kim" }]);
    expect(sent.rolePicks).toEqual([
      { kind: "role", id: ROLE_ID, label: "Cabinet" },
    ]);
    expect(sent.replyToId).toBeNull();
    // Whole minutes, an hour on.
    const ahead = sent.at.getTime() - before;
    expect(ahead).toBeGreaterThan(59 * 60_000);
    expect(ahead).toBeLessThanOrEqual(60 * 60_000 + (opened - before));
    expect(field()).toHaveValue("");
  });

  it("holds what can't be scheduled offline, with why, and keeps the words", async () => {
    const user = userEvent.setup();
    const schedule = vi.fn();
    render(<Harness sendLater={{ offline: true, schedule }} />);
    await user.type(field(), "dues close friday");
    await user.click(clock()!);
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.inAnHour }),
    );
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error", line: SCHEDULE_COPY.offline }),
      ),
    );
    expect(schedule).not.toHaveBeenCalled();
    expect(field()).toHaveValue("dues close friday");
  });

  it("puts the words back, and says why, when scheduling fails", async () => {
    const user = userEvent.setup();
    const schedule = vi.fn(async () => {
      throw new Error("down");
    });
    render(<Harness sendLater={{ offline: false, schedule }} />);
    await user.type(field(), "dues close friday");
    await user.click(clock()!);
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.inAnHour }),
    );
    await waitFor(() => expect(field()).toHaveValue("dues close friday"));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining(`${SCHEDULE_COPY.failed}.`),
      }),
    );
  });

  it("schedules a reply, and lets the reply go once it is scheduled", async () => {
    const user = userEvent.setup();
    const schedule = vi.fn(async () => undefined);
    const onCancelTarget = vi.fn();
    render(
      <Harness
        sendLater={{ offline: false, schedule }}
        target={{
          kind: "reply",
          messageId: "m9",
          name: "Maya Kim",
          text: "when are composites",
        }}
        onCancelTarget={onCancelTarget}
      />,
    );
    await user.type(field(), "friday at 4");
    await user.click(clock()!);
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.inAnHour }),
    );
    await waitFor(() => expect(onCancelTarget).toHaveBeenCalled());
    expect(schedule).toHaveBeenCalledWith(
      expect.objectContaining({ replyToId: "m9", text: "friday at 4" }),
    );
  });

  it("picks a day and time in a dialog, which opens at tomorrow's 9:00 AM", async () => {
    const user = userEvent.setup();
    const schedule = vi.fn(async () => undefined);
    render(<Harness sendLater={{ offline: false, schedule }} />);
    await user.type(field(), "dues close friday");
    await user.click(clock()!);
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.pickDayAndTime }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: SCHEDULE_COPY.scheduleMessage,
    });
    expect(dialog).toHaveTextContent(SCHEDULE_COPY.onYourClock);
    await user.click(
      screen.getByRole("button", { name: SCHEDULE_COPY.schedule }),
    );
    await waitFor(() => expect(schedule).toHaveBeenCalledTimes(1));
    const { at } = (schedule.mock.calls[0] as unknown[])[0] as { at: Date };
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    expect(at.getDate()).toBe(tomorrow.getDate());
    expect(at.getHours()).toBe(9);
    expect(at.getMinutes()).toBe(0);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("puts the people and roles picked back with the words when scheduling fails", async () => {
    const user = userEvent.setup();
    const schedule = vi
      .fn<ComposerSendLater["schedule"]>()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce(undefined);
    render(<Harness sendLater={{ offline: false, schedule }} />);
    await user.type(field(), "@maya{Tab}and @cab{Tab}bring chairs");
    await inAnHour(user);
    await waitFor(() =>
      expect(field()).toHaveValue("@Maya Kim and @Cabinet bring chairs"),
    );
    await inAnHour(user);
    await waitFor(() => expect(schedule).toHaveBeenCalledTimes(2));
    expect(schedule.mock.calls[1]![0]).toEqual(
      expect.objectContaining({
        mentionPicks: [{ user_id: "u3", label: "Maya Kim" }],
        rolePicks: [{ kind: "role", id: ROLE_ID, label: "Cabinet" }],
      }),
    );
  });

  it("clears the files with the words and holds Send while it is out, then puts both back if it fails", async () => {
    const user = userEvent.setup();
    const { schedule, settle } = heldSchedule();
    render(<Harness sendLater={{ offline: false, schedule }} uploadTo="c1" />);
    const input =
      document.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, {
      target: {
        files: [
          new File([new Uint8Array(10)], "flyer.png", { type: "image/png" }),
        ],
      },
    });
    expect(
      await screen.findByRole("img", { name: "flyer.png" }),
    ).toBeInTheDocument();
    await user.type(field(), "rush flyer");
    await inAnHour(user);
    await waitFor(() => expect(schedule).toHaveBeenCalledTimes(1));
    expect(schedule.mock.calls[0]![0]).toEqual(
      expect.objectContaining({
        attachments: [expect.objectContaining({ filename: "flyer.png" })],
      }),
    );
    // Gone from the box as the request goes, so nothing can post it twice.
    expect(field()).toHaveValue("");
    expect(screen.queryByRole("img", { name: "flyer.png" })).toBeNull();
    expect(send()).toHaveAttribute("aria-disabled", "true");
    await act(async () => settle().fail(new Error("down")));
    expect(field()).toHaveValue("rush flyer");
    expect(
      await screen.findByRole("img", { name: "flyer.png" }),
    ).toBeInTheDocument();
    expect(send()).toHaveAttribute("aria-disabled", "false");
  });

  it("keeps Send held while it is out, even for words written meanwhile", async () => {
    const user = userEvent.setup();
    const { schedule, settle } = heldSchedule();
    const onSend = vi.fn();
    render(
      <Harness sendLater={{ offline: false, schedule }} onSend={onSend} />,
    );
    await user.type(field(), "dues close friday");
    await inAnHour(user);
    await user.type(field(), "and one more");
    expect(send()).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    await act(async () => settle().ok());
    expect(send()).toHaveAttribute("aria-disabled", "false");
  });

  it("keeps the day and time open when scheduling fails, and says why in an error toast", async () => {
    const user = userEvent.setup();
    const { schedule, settle } = heldSchedule();
    render(<Harness sendLater={{ offline: false, schedule }} />);
    await user.type(field(), "dues close friday");
    await user.click(clock()!);
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.pickDayAndTime }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: SCHEDULE_COPY.scheduleMessage,
    });
    await user.click(
      screen.getByRole("button", { name: SCHEDULE_COPY.schedule }),
    );
    await waitFor(() => expect(schedule).toHaveBeenCalledTimes(1));
    // The box emptied, and the clock with it; the dialog stays.
    expect(clock()).toBeNull();
    expect(dialog).toBeInTheDocument();
    await act(async () => settle().fail(new Error("The server is busy.")));
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining(`${SCHEDULE_COPY.failed}.`),
        }),
      ),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("keeps the day and time open on a refusal, too", async () => {
    const user = userEvent.setup();
    const schedule = vi.fn();
    const view = render(<Harness sendLater={{ offline: false, schedule }} />);
    await user.type(field(), "dues close friday");
    await user.click(clock()!);
    await user.click(
      screen.getByRole("menuitem", { name: SCHEDULE_COPY.pickDayAndTime }),
    );
    const dialog = await screen.findByRole("dialog");
    view.rerender(<Harness sendLater={{ offline: true, schedule }} />);
    await user.click(
      screen.getByRole("button", { name: SCHEDULE_COPY.schedule }),
    );
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error", line: SCHEDULE_COPY.offline }),
      ),
    );
    expect(dialog).toBeInTheDocument();
    expect(schedule).not.toHaveBeenCalled();
  });

  it("says a failure that lands after the conversation was left in a toast, with the words", async () => {
    const user = userEvent.setup();
    const { schedule, settle } = heldSchedule();
    const view = render(<Harness sendLater={{ offline: false, schedule }} />);
    await user.type(field(), "dues close friday");
    await inAnHour(user);
    await waitFor(() => expect(schedule).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => settle().fail(new Error("The server is busy.")));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: SCHEDULE_COPY.notScheduled(
          errorCopy(new Error("The server is busy.")),
          "dues close friday",
        ),
        tone: "error",
      }),
    );
  });
});
