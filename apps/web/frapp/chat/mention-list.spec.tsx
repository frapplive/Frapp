import "fake-indexeddb/auto";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import { COMPOSER_WORDS } from "@repo/validation";
import { loadDraft } from "@/lib/chat/offline-queue";
import { useChannelDraft } from "@/lib/chat/use-channel-draft";
import { mentionListSaid } from "@repo/hooks/mention-rows";
import { Composer } from "./composer";
import { MentionList } from "./mention-list";
import type { ComposerMentions } from "@repo/hooks/composer-mentions";

/**
 * The composer's `@` list, step 3d of #6450 (R6Composer, "Mentioning a
 * person or a role"): people first, then roles with how many each reaches,
 * in a new message and an edit alike, and a person picked goes with the
 * send. Which rows and in what order is `mentionPickerRows`'s, specced in
 * `@repo/validation`; this is the list around them.
 */
const { taskLabelForStub, refreshTaskMentionsStub } = vi.hoisted(() => ({
  taskLabelForStub: () => "+Task",
  refreshTaskMentionsStub: () => undefined,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useGifAvailability: () => ({ available: false, provider: "" }),
  useRequestChatUploadUrls: () => ({ mutateAsync: vi.fn() }),
  useUploadSignedUrl: () => ({ mutateAsync: vi.fn() }),
}));
// An edit's `+` links read as the label a pick writes (#6990).
vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // The `+` list's reads, which need a query client.
  useRecordMentionsOn: () => ({
    tasks: false,
    events: false,
    documents: false,
    any: false,
  }),
  useRecordMentionOptions: () => ({ options: [], isLoading: false }),
  useRecordMentionLabelFor: () => taskLabelForStub,
}));
// What went out, for the tasks it links (#7062).
vi.mock("@repo/hooks/task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => refreshTaskMentionsStub,
}));

/** Whose drafts a stored composer keeps (`useChatDraftScope`). */
const DRAFTS = { userId: "auth-alice" };
vi.mock("@/lib/chat/chat-scope", () => ({
  useChatDraftScope: () => DRAFTS,
}));

afterEach(cleanup);

/** A role's saved id, which a role pick carries (#7614). */
const ROLE_ID = "6f1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e0f";

const MENTIONS: ComposerMentions = {
  members: [
    { user_id: "u1", display_name: "Cole Hartman", avatar_url: null },
    { user_id: "u2", display_name: "Ben Castillo", avatar_url: null },
    { user_id: "u3", display_name: "Maya Kim", avatar_url: null },
  ],
  roles: [
    { role_id: "r1", name: "Cabinet", mentionable: true, member_count: 6 },
    {
      role_id: "r2",
      name: "Committee chairs",
      mentionable: true,
      member_count: 8,
    },
    { role_id: "r3", name: "Alumni", mentionable: false, member_count: 40 },
    // The whole channel says who it reaches, never a count.
    { role_id: "r4", name: "everyone", mentionable: true, member_count: 26 },
  ],
  spacedNames: ["Committee chairs", "Cole Hartman", "Ben Castillo", "Maya Kim"],
  titleOf: (id) =>
    id === "u1"
      ? "Recruitment Chair"
      : id === "u2"
        ? "Stewardship Chair"
        : null,
  avatarFor: () => null,
  avatarTintFor: () => ({ fill: "#333", text: "#eee" }) as never,
};

function Harness({
  onSend = vi.fn(),
  onSaveEdit = vi.fn(async () => undefined),
  onForward,
  target = null,
  initialDraft = "",
  mentions = MENTIONS,
}: {
  mentions?: ComposerMentions;
  onSend?: (...args: unknown[]) => void;
  onSaveEdit?: (...args: unknown[]) => Promise<void>;
  onForward?: (...args: unknown[]) => Promise<void>;
  target?: ComposerTarget | null;
  initialDraft?: string;
}) {
  const [draft, setDraft] = useState(initialDraft);
  return (
    <Composer
      placeholder="Message # general"
      draft={draft}
      onDraftChange={setDraft}
      target={target}
      onCancelTarget={() => undefined}
      onSend={onSend}
      onSaveEdit={onSaveEdit}
      onForward={onForward}
      onTyping={() => undefined}
      mentions={mentions}
    />
  );
}

const field = () => screen.getByRole("textbox");
const list = () =>
  screen.queryByRole("listbox", { name: COMPOSER_WORDS.mentionList });
const options = () =>
  within(list() as HTMLElement)
    .getAllByRole("option")
    .map((option) => option.textContent);

describe("the composer's @ list (R6Composer)", () => {
  it("lists people first with their titles, then the roles that can be pinged with how many each reaches", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "can @");
    expect(options()).toEqual([
      "CHCole HartmanRecruitment Chair",
      "BCBen CastilloStewardship Chair",
      "MKMaya Kim",
      "Cabinet6 people",
      "Committee chairs8 people",
    ]);
    // A line between the people and the roles, and nowhere else.
    const divider = (name: RegExp) =>
      screen.getByRole("option", { name }).previousElementSibling;
    expect(divider(/Cabinet/)).toHaveAttribute("aria-hidden", "true");
    expect(divider(/Committee chairs/)).toBeNull();
    expect(divider(/Maya Kim/)).toBeNull();
    // A role the member may not ping is never offered.
    expect(screen.queryByText("Alumni")).not.toBeInTheDocument();
  });

  it("narrows as the name is typed, and isn't drawn when nothing matches", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "can @c");
    expect(options()).toEqual([
      "CHCole HartmanRecruitment Chair",
      "BCBen CastilloStewardship Chair",
      "Cabinet6 people",
      "Committee chairs8 people",
    ]);
    await user.type(field(), "zz");
    expect(list()).not.toBeInTheDocument();
  });

  it("moves with the arrows, picks with Enter, and sends the person picked beside the words", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "can @c");
    expect(field()).toHaveAttribute(
      "aria-activedescendant",
      expect.stringContaining("member-u1"),
    );
    await user.keyboard("{ArrowDown}");
    expect(field()).toHaveAttribute(
      "aria-activedescendant",
      expect.stringContaining("member-u2"),
    );
    await user.keyboard("{Enter}");
    expect(field()).toHaveValue("can @Ben Castillo ");
    expect(list()).not.toBeInTheDocument();
    // Enter picked; it sent nothing.
    expect(onSend).not.toHaveBeenCalled();
    await user.type(field(), "has it{Enter}");
    expect(onSend).toHaveBeenCalledWith(
      "can @Ben Castillo has it",
      [],
      [{ user_id: "u2", label: "Ben Castillo" }],
      [],
    );
  });

  it("works in a forward's note, and the person picked goes with the forward (#6524)", async () => {
    const onForward = vi.fn(async () => undefined);
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(
      <Harness
        onSend={onSend}
        onForward={onForward}
        target={{
          kind: "forward",
          messageId: "m7",
          name: "Maya Kim",
          text: "the van leaves at six",
        }}
      />,
    );
    await user.type(field(), "@be");
    await user.keyboard("{Enter}");
    expect(field()).toHaveValue("@Ben Castillo ");
    await user.type(field(), "see this{Enter}");
    expect(onForward).toHaveBeenCalledWith("m7", "@Ben Castillo see this", [
      { user_id: "u2", label: "Ben Castillo" },
    ]);
    expect(onSend).not.toHaveBeenCalled();
  });

  it("keeps the list open across a space while the words still spell a role, so Enter picks the plural", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(
      <Harness
        onSend={onSend}
        mentions={{
          ...MENTIONS,
          roles: [
            ...MENTIONS.roles,
            {
              role_id: "7a1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e01",
              name: "New member",
              kind: "role",
              mentionable: true,
              member_count: 1,
            },
            {
              role_id: "7a1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e02",
              name: "New members",
              kind: "role",
              mentionable: true,
              member_count: 9,
            },
          ],
          spacedNames: [...MENTIONS.spacedNames, "New members", "New member"],
        }}
      />,
    );
    await user.type(field(), "@new members");
    expect(options()).toHaveLength(1);
    expect(options()[0]).toContain("New members");
    await user.keyboard("{Enter}");
    expect(field()).toHaveValue("@New members ");
    await user.keyboard("clean up{Enter}");
    expect(onSend).toHaveBeenCalledWith(
      "@New members clean up",
      [],
      [],
      [
        {
          kind: "role",
          id: "7a1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e02",
          label: "New members",
        },
      ],
    );
  });

  it("picks a role with a click, which keeps the cursor in the field and sends no person", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "@cab");
    await user.click(screen.getByRole("option", { name: /Cabinet/ }));
    expect(field()).toHaveValue("@Cabinet ");
    expect(field()).toHaveFocus();
    await user.keyboard("meet at 7{Enter}");
    expect(onSend).toHaveBeenCalledWith("@Cabinet meet at 7", [], [], []);
  });

  it("holds a role by its saved id and sends it as a role pick, in the role's colour in the list (#7614)", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(
      <Harness
        onSend={onSend}
        mentions={{
          ...MENTIONS,
          roles: [
            {
              role_id: ROLE_ID,
              name: "Committee chairs",
              kind: "role",
              mentionable: true,
              member_count: 8,
              color: "#8fa8ff",
            },
            // Too dark to read: no tint, as its chip has none.
            {
              role_id: "r5",
              name: "Cabinet",
              mentionable: true,
              color: "#6B7280",
            },
          ],
        }}
      />,
    );
    await user.type(field(), "@comm");
    const row = screen.getByRole("option", { name: /Committee chairs/ });
    // Its symbol wears the role's colour; the name beside it says which.
    expect(row.querySelector("span[style]")).toHaveStyle({
      color: "#8FA8FF",
    });
    await user.click(row);
    await user.keyboard("meet at 7{Enter}");
    expect(onSend).toHaveBeenCalledWith(
      "@Committee chairs meet at 7",
      [],
      [],
      [{ kind: "role", id: ROLE_ID, label: "Committee chairs" }],
    );
    await user.type(field(), "@cab");
    expect(
      screen
        .getByRole("option", { name: /Cabinet/ })
        .querySelector("span[style]"),
    ).toBeNull();
  });

  it("sends no role pick for a role whose words were taken out, or one with no saved id", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    // `Cabinet` here has no saved id, as `@here` has none.
    await user.type(field(), "@cab{Tab}hi{Enter}");
    expect(onSend).toHaveBeenLastCalledWith("@Cabinet hi", [], [], []);
  });

  it("drops a pick whose name was taken back out of the words", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "@maya{Tab}");
    expect(field()).toHaveValue("@Maya Kim ");
    await user.clear(field());
    await user.type(field(), "never mind{Enter}");
    expect(onSend).toHaveBeenCalledWith("never mind", [], [], []);
  });

  it("closes on Escape and stays closed for that @, without stopping a reply", async () => {
    const onCancelTarget = vi.fn();
    const user = userEvent.setup();
    function Replying() {
      const [draft, setDraft] = useState("");
      return (
        <Composer
          placeholder="Message # general"
          draft={draft}
          onDraftChange={setDraft}
          target={{
            kind: "reply",
            messageId: "m1",
            name: "Devin",
            text: "who",
          }}
          onCancelTarget={onCancelTarget}
          onSend={vi.fn()}
          onSaveEdit={async () => undefined}
          onTyping={() => undefined}
          mentions={MENTIONS}
        />
      );
    }
    render(<Replying />);
    await user.type(field(), "@co");
    expect(list()).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(list()).not.toBeInTheDocument();
    expect(onCancelTarget).not.toHaveBeenCalled();
    await user.type(field(), "l");
    expect(list()).not.toBeInTheDocument();
    // A new @ opens it again; Escape with it shut stops the reply.
    await user.type(field(), " @b");
    expect(list()).toBeInTheDocument();
    await user.keyboard("{Escape}{Escape}");
    expect(onCancelTarget).toHaveBeenCalledTimes(1);
  });

  it("doesn't open on an edit's words until the member types, then saves the person picked while editing", async () => {
    const onSaveEdit = vi.fn(async () => undefined);
    const user = userEvent.setup();
    render(
      <Harness
        onSaveEdit={onSaveEdit}
        target={{ kind: "edit", messageId: "m2", text: "ask @co" }}
      />,
    );
    expect(field()).toHaveValue("ask @co");
    expect(list()).not.toBeInTheDocument();
    await user.type(field(), "l");
    await user.keyboard("{Enter}");
    expect(field()).toHaveValue("ask @Cole Hartman ");
    await user.keyboard("{Enter}");
    expect(onSaveEdit).toHaveBeenCalledWith(
      "m2",
      "ask @Cole Hartman",
      [{ user_id: "u1", label: "Cole Hartman" }],
      [],
    );
  });

  it("draws a picked person and a picked role as their chips, over a field whose own words don't show (#8370)", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        mentions={{
          ...MENTIONS,
          roles: [
            {
              role_id: ROLE_ID,
              name: "Cabinet",
              kind: "role",
              mentionable: true,
              member_count: 6,
              color: "#8fa8ff",
            },
          ],
        }}
      />,
    );
    // Nothing picked: the field draws its own words.
    await user.type(field(), "hi ");
    expect(screen.queryByTestId("field-chips")).not.toBeInTheDocument();
    expect(field().style.color).toBe("");
    await user.type(field(), "@maya{Tab}and @cab{Tab}");
    const layer = screen.getByTestId("field-chips");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer).toHaveTextContent("hi @Maya Kim and @Cabinet");
    expect(field().style.color).toBe("transparent");
    const person = layer.querySelector('[data-chip="person"]') as HTMLElement;
    const role = layer.querySelector('[data-chip="role"]') as HTMLElement;
    expect(person).toHaveTextContent("@Maya Kim");
    expect(person).toHaveClass("fr:text-accent-text");
    expect(person.style.color).toBe("");
    expect(role).toHaveTextContent("@Cabinet");
    expect(role).toHaveStyle({ color: "#8FA8FF" });
    // A pick cut short is words again.
    await user.type(field(), "{Backspace}{Backspace}");
    expect(
      screen.getByTestId("field-chips").querySelector('[data-chip="role"]'),
    ).toBeNull();
  });

  it("opens an edit with the people and roles its message reached as picks, drawn and kept (#8371)", async () => {
    const onSaveEdit = vi.fn(async () => undefined);
    const user = userEvent.setup();
    render(
      <Harness
        onSaveEdit={onSaveEdit}
        mentions={{
          ...MENTIONS,
          roles: [
            {
              role_id: ROLE_ID,
              name: "Cabinet",
              kind: "role",
              mentionable: true,
              member_count: 6,
            },
          ],
        }}
        target={{
          kind: "edit",
          messageId: "m3",
          text: "@Maya Kim and @Cabinet at 7",
          mentioned: ["u3"],
          rolePicks: [{ kind: "role", id: ROLE_ID, label: "Cabinet" }],
        }}
      />,
    );
    const layer = screen.getByTestId("field-chips");
    expect(layer.querySelector('[data-chip="person"]')).toHaveTextContent(
      "@Maya Kim",
    );
    expect(layer.querySelector('[data-chip="role"]')).toHaveTextContent(
      "@Cabinet",
    );
    await user.type(field(), "!{Enter}");
    expect(onSaveEdit).toHaveBeenCalledWith(
      "m3",
      "@Maya Kim and @Cabinet at 7!",
      [{ user_id: "u3", label: "Maya Kim" }],
      [{ kind: "role", id: ROLE_ID, label: "Cabinet" }],
    );
  });

  it("reads an edit's picks again once the chapter's names come in (#8371)", async () => {
    const target: ComposerTarget = {
      kind: "edit",
      messageId: "m4",
      text: "@Maya Kim at 7",
      mentioned: ["u3"],
    };
    const { rerender } = render(
      <Harness
        target={target}
        mentions={{ ...MENTIONS, members: [], roles: [] }}
      />,
    );
    expect(screen.queryByTestId("field-chips")).not.toBeInTheDocument();
    rerender(<Harness target={target} mentions={MENTIONS} />);
    expect(
      screen.getByTestId("field-chips").querySelector('[data-chip="person"]'),
    ).toHaveTextContent("@Maya Kim");
  });

  it("says who @everyone reaches rather than counting it", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "@ev");
    expect(options()).toEqual(["everyoneNotifies the whole channel"]);
  });

  it("starts again on the first row as the name goes on", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "@");
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(field()).toHaveAttribute(
      "aria-activedescendant",
      expect.stringContaining("role-r1"),
    );
    await user.type(field(), "b");
    await user.keyboard("{Enter}");
    expect(field()).toHaveValue("@Ben Castillo ");
  });

  it("leaves with Shift+Tab rather than picking", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "cc @");
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(field()).not.toHaveFocus();
    expect(field()).toHaveValue("cc @");
  });

  it("puts the cursor after a handle that was already written in full", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "@Maya Kim hi");
    // Back into the handle: the list opens on it again.
    (field() as HTMLTextAreaElement).setSelectionRange(5, 5);
    fireEvent.select(field());
    expect(list()).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(field()).toHaveValue("@Maya Kim hi");
    expect((field() as HTMLTextAreaElement).selectionStart).toBe(10);
  });

  it("spends a message's picks with it: the next message that names them by hand carries none", async () => {
    const onSend = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSend={onSend} />);
    await user.type(field(), "@maya{Enter}");
    await user.keyboard("{Enter}");
    expect(onSend).toHaveBeenLastCalledWith(
      "@Maya Kim",
      [],
      [{ user_id: "u3", label: "Maya Kim" }],
      [],
    );
    await user.type(field(), "@Maya Kim again");
    await user.keyboard("{Escape}{Enter}");
    expect(onSend).toHaveBeenLastCalledWith("@Maya Kim again", [], [], []);
  });

  it("keeps a draft's picks while a message is edited, and drops an edit's picks when it is given up", async () => {
    const onSend = vi.fn();
    const onSaveEdit = vi.fn(async () => undefined);
    const user = userEvent.setup();
    const edit: ComposerTarget = {
      kind: "edit",
      messageId: "m2",
      text: "ask",
    };
    const view = render(
      <Harness onSend={onSend} onSaveEdit={onSaveEdit} initialDraft="" />,
    );
    await user.type(field(), "@maya{Enter}");
    // Edit another message, pick someone there, and give it up.
    view.rerender(
      <Harness onSend={onSend} onSaveEdit={onSaveEdit} target={edit} />,
    );
    await user.type(field(), " @cole{Enter}");
    view.rerender(<Harness onSend={onSend} onSaveEdit={onSaveEdit} />);
    // The draft comes back with its pick.
    expect(field()).toHaveValue("@Maya Kim ");
    await user.keyboard("{Enter}");
    expect(onSend).toHaveBeenLastCalledWith(
      "@Maya Kim",
      [],
      [{ user_id: "u3", label: "Maya Kim" }],
      [],
    );
    // Editing the same message again, the given-up pick is gone.
    view.rerender(
      <Harness
        onSend={onSend}
        onSaveEdit={onSaveEdit}
        target={{ ...edit, text: "ask @Cole Hartman" }}
      />,
    );
    await user.click(field());
    // A change, so the save goes out (an unchanged one just closes).
    await user.keyboard("{End}?{Enter}");
    expect(onSaveEdit).toHaveBeenLastCalledWith(
      "m2",
      "ask @Cole Hartman?",
      [],
      [],
    );
  });

  it("keeps a draft's picks when an edit is saved in between", async () => {
    const onSend = vi.fn();
    const onSaveEdit = vi.fn(async () => undefined);
    const user = userEvent.setup();
    const view = render(<Harness onSend={onSend} onSaveEdit={onSaveEdit} />);
    await user.type(field(), "@maya{Enter}");
    view.rerender(
      <Harness
        onSend={onSend}
        onSaveEdit={onSaveEdit}
        target={{ kind: "edit", messageId: "m2", text: "ask" }}
      />,
    );
    await user.type(field(), " @cole{Enter}");
    await user.keyboard("{Enter}");
    expect(onSaveEdit).toHaveBeenLastCalledWith(
      "m2",
      "ask @Cole Hartman",
      [{ user_id: "u1", label: "Cole Hartman" }],
      [],
    );
    view.rerender(<Harness onSend={onSend} onSaveEdit={onSaveEdit} />);
    await user.click(field());
    await user.keyboard("{End}{Enter}");
    expect(onSend).toHaveBeenLastCalledWith(
      "@Maya Kim",
      [],
      [{ user_id: "u3", label: "Maya Kim" }],
      [],
    );
  });

  it("sends the person picked in a draft that came back from storage (#6844)", async () => {
    // As a conversation mounts it: the draft kept by `useChannelDraft`, in
    // the real table. A second Cole Hartman would otherwise be told apart
    // only by the pick, and a reload used to drop it.
    function Stored({ onSend = vi.fn() }: { onSend?: () => void }) {
      const kept = useChannelDraft("channel-a");
      return (
        <Composer
          placeholder="Message # general"
          draft={kept.draft}
          onDraftChange={kept.setDraft}
          draftPicks={kept.picks}
          onDraftPicksChange={kept.setPicks}
          target={null}
          onCancelTarget={() => undefined}
          onSend={onSend}
          onSaveEdit={async () => undefined}
          onTyping={() => undefined}
          mentions={MENTIONS}
        />
      );
    }
    const onSend = vi.fn();
    const user = userEvent.setup();
    const first = render(<Stored />);
    await user.type(field(), "@col{Enter}");
    expect(field()).toHaveValue("@Cole Hartman ");
    await waitFor(async () =>
      expect((await loadDraft(DRAFTS, "channel-a")).picks.people).toEqual([
        { user_id: "u1", label: "Cole Hartman" },
      ]),
    );
    first.unmount();

    render(<Stored onSend={onSend} />);
    await waitFor(() => expect(field()).toHaveValue("@Cole Hartman "));
    await user.click(field());
    await user.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith(
      "@Cole Hartman",
      [],
      [{ user_id: "u1", label: "Cole Hartman" }],
      [],
    );
  });

  it("isn't offered inside an email address", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), "mail cole@co");
    expect(list()).not.toBeInTheDocument();
  });
});

it("names Frapp's own row with its mark, and picks it", () => {
  const ask = { kind: "ask", label: "Frapp Intelligence" } as const;
  const pick = vi.fn();
  render(
    <MentionList
      list={{
        ...({} as Parameters<typeof MentionList>[0]["list"]),
        open: true,
        popup: { controls: "at", active: "at-ask" },
        rows: [ask],
        said: mentionListSaid([ask], null, NO_KINDS, new Date(2026, 11, 28)),
        current: 0,
        pick,
      }}
    />,
  );
  expect(screen.getByText("Intelligence")).toBeVisible();
  fireEvent.click(screen.getByRole("option", { name: /Frapp Intelligence/ }));
  expect(pick).toHaveBeenCalledWith(ask);
});
const NO_KINDS = { tasks: false, events: false, documents: false };
