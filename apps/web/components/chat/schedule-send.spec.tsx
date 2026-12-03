import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  lastStubEditorProps,
  STUB_PICKS,
  stubMentionList,
} from "@/tests/inline-editor-stub";

const mocks = vi.hoisted(() => ({
  rows: [] as unknown[],
  sendNow: vi.fn(),
  remove: vi.fn(),
  update: vi.fn(),
}));

// An edit's text is the chat's own editor (#6532), which draws no document in
// jsdom: the shared stub keeps its contract.
vi.mock("./deferred-inline-editor", async () => ({
  InlineMessageEditor: (await import("@/tests/inline-editor-stub"))
    .StubInlineEditor,
}));

vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useScheduledMessages: () => ({ data: mocks.rows }),
    useSendScheduledMessageNow: () => ({
      mutate: mocks.sendNow,
      isPending: false,
    }),
    useDeleteScheduledMessage: () => ({
      mutate: mocks.remove,
      isPending: false,
    }),
    useUpdateScheduledMessage: () => ({
      mutate: mocks.update,
      isPending: false,
    }),
  };
});

const { ScheduleSendButton, ScheduledMessagesBar } =
  await import("./schedule-send");

const row = (over: Record<string, unknown> = {}) => ({
  id: "s-1",
  channel_id: "chan-1",
  content: "Chapter at 8",
  mention_picks: null,
  attachments: [],
  reply_to_id: null,
  thread_root_id: null,
  send_at: new Date(Date.now() + 86_400_000).toISOString(),
  status: "pending",
  failure_reason: null,
  created_at: "2026-11-13T20:00:00.000Z",
  updated_at: "2026-11-13T20:00:00.000Z",
  ...over,
});

beforeEach(() => {
  stubMentionList.open = false;
  mocks.rows = [];
  mocks.sendNow.mockReset();
  mocks.remove.mockReset();
  mocks.update.mockReset();
});

describe("ScheduleSendButton (#4956)", () => {
  it("schedules for tomorrow at 9 from the menu", async () => {
    const onSchedule = vi.fn().mockResolvedValue(undefined);
    render(<ScheduleSendButton disabled={false} onSchedule={onSchedule} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Schedule message" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /^Tomorrow at/ }),
    );
    const at: Date = onSchedule.mock.calls[0]?.[0];
    expect(at.getHours()).toBe(9);
    expect(at.getMinutes()).toBe(0);
    expect(at.getTime()).toBeGreaterThan(Date.now());
  });

  it("custom time: refuses the past, and schedules a time it can use", async () => {
    const onSchedule = vi.fn().mockResolvedValue(undefined);
    render(<ScheduleSendButton disabled={false} onSchedule={onSchedule} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Schedule message" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Custom time…" }),
    );
    const date = await screen.findByLabelText("Date");
    const time = screen.getByLabelText("Time");
    fireEvent.change(date, { target: { value: "2020-01-01" } });
    fireEvent.change(time, { target: { value: "9am" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/future/);
    expect(screen.getByRole("button", { name: "Schedule" })).toBeDisabled();
    const soon = new Date(Date.now() + 2 * 86_400_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    fireEvent.change(date, {
      target: {
        value: `${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())}`,
      },
    });
    await userEvent.click(screen.getByRole("button", { name: "Schedule" }));
    const at: Date | undefined = onSchedule.mock.calls[0]?.[0];
    expect(at?.getHours()).toBe(9);
    expect(at?.getDate()).toBe(soon.getDate());
  });

  it("custom time: says so when the typed date can't be read", async () => {
    const onSchedule = vi.fn().mockResolvedValue(undefined);
    render(<ScheduleSendButton disabled={false} onSchedule={onSchedule} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Schedule message" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Custom time…" }),
    );
    const date = await screen.findByLabelText("Date");
    await userEvent.clear(date);
    await userEvent.type(date, "someday");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Try a date like Friday or November 14, and a time like 7pm.",
    );
    expect(screen.getByRole("button", { name: "Schedule" })).toBeDisabled();
  });

  it("custom time: a bare hour reads near the time shown, 8 as 8 AM", async () => {
    const onSchedule = vi.fn().mockResolvedValue(undefined);
    render(<ScheduleSendButton disabled={false} onSchedule={onSchedule} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Schedule message" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Custom time…" }),
    );
    const time = await screen.findByLabelText("Time");
    await userEvent.clear(time);
    await userEvent.type(time, "8");
    await userEvent.click(screen.getByRole("button", { name: "Schedule" }));
    const at: Date | undefined = onSchedule.mock.calls[0]?.[0];
    expect(at?.getHours()).toBe(8);
  });

  it("is disabled with nothing to schedule", () => {
    render(<ScheduleSendButton disabled onSchedule={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: "Schedule message" }),
    ).toBeDisabled();
  });
});

describe("ScheduledMessagesBar (#4956)", () => {
  it("draws nothing when the member has nothing scheduled here", () => {
    const { container } = render(<ScheduledMessagesBar channelId="chan-1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("counts them, says how many didn't send, and opens the list", async () => {
    mocks.rows = [
      row(),
      row({ id: "s-2", status: "failed", failure_reason: "no_access" }),
    ];
    render(<ScheduledMessagesBar channelId="chan-1" />);
    const bar = screen.getByRole("button", { name: /2 scheduled messages/ });
    expect(bar).toHaveTextContent("1 not sent");
    await userEvent.click(bar);
    expect(
      await screen.findByText("Not sent: you can no longer post here."),
    ).toBeInTheDocument();
    // A failed one is edited to go again; it offers no Send now.
    expect(screen.getAllByRole("button", { name: "Send now" })).toHaveLength(1);
  });

  it("says what a row carries besides its text (#4971)", async () => {
    mocks.rows = [
      row({
        content: "",
        reply_to_id: "m-1",
        attachments: [
          { filename: "IMG_1.jpg", content_type: "image/jpeg" },
          { filename: "dues.pdf", content_type: "application/pdf" },
        ],
      }),
    ];
    render(<ScheduledMessagesBar channelId="chan-1" />);
    await userEvent.click(screen.getByRole("button", { name: /1 scheduled/ }));
    const extras = await screen.findByText(/Reply · 1 photo · 1 file/);
    expect(extras).toHaveTextContent("IMG_1.jpg, dues.pdf");
  });

  it("sends one now and deletes one", async () => {
    mocks.rows = [row()];
    render(<ScheduledMessagesBar channelId="chan-1" />);
    await userEvent.click(screen.getByRole("button", { name: /1 scheduled/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Send now" }),
    );
    expect(mocks.sendNow).toHaveBeenCalledWith("s-1", expect.anything());
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(mocks.remove).toHaveBeenCalledWith("s-1", expect.anything());
  });

  it("a failed one with an unreadable time typed is not sent at once", async () => {
    mocks.rows = [row({ status: "failed", failure_reason: "no_access" })];
    render(<ScheduledMessagesBar channelId="chan-1" />);
    await userEvent.click(screen.getByRole("button", { name: /1 scheduled/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    // The date field takes no time, so "tomorrow 3pm" reads as nothing.
    await userEvent.type(screen.getByLabelText("Date"), "tomorrow 3pm");
    expect(screen.getByRole("alert")).toHaveTextContent(/Try a date like/);
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await userEvent.click(save);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("edits the time with a typed one", async () => {
    const sendAt = new Date(Date.now() + 2 * 86_400_000);
    sendAt.setHours(9, 0, 0, 0);
    mocks.rows = [row({ send_at: sendAt.toISOString() })];
    render(<ScheduledMessagesBar channelId="chan-1" />);
    await userEvent.click(screen.getByRole("button", { name: /1 scheduled/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const time = screen.getByLabelText("Time");
    await userEvent.clear(time);
    await userEvent.type(time, "3:30pm");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const sent = mocks.update.mock.calls[0]?.[0] as { sendAt: Date };
    expect(sent.sendAt.getHours()).toBe(15);
    expect(sent.sendAt.getMinutes()).toBe(30);
    expect(sent.sendAt.getDate()).toBe(sendAt.getDate());
  });

  it("edits the text and keeps the time", async () => {
    const sendAt = new Date(Date.now() + 2 * 86_400_000);
    sendAt.setSeconds(0, 0);
    mocks.rows = [row({ send_at: sendAt.toISOString() })];
    render(<ScheduledMessagesBar channelId="chan-1" />);
    await userEvent.click(screen.getByRole("button", { name: /1 scheduled/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const box = screen.getByRole("textbox", { name: "Message" });
    await userEvent.clear(box);
    await userEvent.type(box, "Chapter at 9");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    // The time wasn't touched, so it isn't sent; the text's picks are.
    expect(mocks.update).toHaveBeenCalledWith(
      { id: "s-1", content: "Chapter at 9", mentionPicks: [] },
      expect.anything(),
    );
    void sendAt;
  });

  it("is the chat editor, its @ list mounted in the dialog (#6532)", async () => {
    mocks.rows = [row()];
    render(<ScheduledMessagesBar channelId="chan-1" />);
    await userEvent.click(screen.getByRole("button", { name: /1 scheduled/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const props = lastStubEditorProps()!;
    expect(props.value).toBe("Chapter at 8");
    const dialog = screen.getByRole("dialog");
    expect(dialog.matches(props.mentionContainer!)).toBe(true);
  });

  it("closes an open @ list on Escape, keeping the edit, and only then the dialog (#6532)", async () => {
    mocks.rows = [row()];
    render(<ScheduledMessagesBar channelId="chan-1" />);
    await userEvent.click(screen.getByRole("button", { name: /1 scheduled/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    stubMentionList.open = true;
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends a new @ pick with the stored ones the text still writes (#6532)", async () => {
    const devin = { user_id: "u-devin", label: "Devin" };
    const sam = { user_id: "u-sam", label: "Sam" };
    mocks.rows = [
      row({ content: "@Devin @Sam chapter at 8", mention_picks: [devin, sam] }),
    ];
    render(<ScheduledMessagesBar channelId="chan-1" />);
    await userEvent.click(screen.getByRole("button", { name: /1 scheduled/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const box = screen.getByRole("textbox", { name: "Message" });
    await userEvent.clear(box);
    // Enter saves, as in a message's Edit.
    await userEvent.type(box, "@Devin @Alice Chen chapter at 9{Enter}");
    expect(mocks.update).toHaveBeenCalledWith(
      {
        id: "s-1",
        content: "@Devin @Alice Chen chapter at 9",
        mentionPicks: [STUB_PICKS[0], devin],
      },
      expect.anything(),
    );
  });
});
