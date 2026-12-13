import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import { SCHEDULE_COPY } from "@repo/hooks";
import { Composer, type ComposerSendLater } from "./composer";
import type { ComposerMentions } from "./mention-list";

/**
 * Send later in the new look (R15Messages, #4956): a clock beside Send once
 * there is something to send, its three ready times and a day and time of
 * the member's own, and today's rules for what can't be scheduled and what
 * comes back when it fails.
 */
const { taskLabelForStub, refreshTaskMentionsStub } = vi.hoisted(() => ({
  taskLabelForStub: () => "+Task",
  refreshTaskMentionsStub: () => undefined,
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
  useRecordMentionLabelFor: () => taskLabelForStub,
  useRefreshTaskMentionsAfterSend: () => refreshTaskMentionsStub,
  useRequestChatUploadUrl: () => ({ mutateAsync: vi.fn() }),
  useUploadSignedUrl: () => ({ mutateAsync: vi.fn() }),
}));

afterEach(cleanup);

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

function Harness({
  sendLater,
  target = null,
  onCancelTarget = () => undefined,
}: {
  sendLater: ComposerSendLater;
  target?: ComposerTarget | null;
  onCancelTarget?: () => void;
}) {
  const [draft, setDraft] = useState("");
  return (
    <Composer
      placeholder="Message # general"
      draft={draft}
      onDraftChange={setDraft}
      target={target}
      onCancelTarget={onCancelTarget}
      onSend={vi.fn()}
      onSaveEdit={vi.fn(async () => undefined)}
      onTyping={() => undefined}
      mentions={MENTIONS}
      sendLater={sendLater}
    />
  );
}

const field = () => screen.getByRole("textbox");
const clock = () =>
  screen.queryByRole("button", { name: SCHEDULE_COPY.sendLater });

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
    expect(ahead).toBeLessThanOrEqual(60 * 60_000);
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
    expect(await screen.findByText(SCHEDULE_COPY.offline)).toBeInTheDocument();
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
    expect(
      screen.getByText(new RegExp(`^${SCHEDULE_COPY.failed}\\.`)),
    ).toBeInTheDocument();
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
});
