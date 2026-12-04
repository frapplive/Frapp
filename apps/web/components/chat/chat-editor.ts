import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { ReactNodeViewRenderer, type JSONContent } from "@tiptap/react";
import Mention from "@tiptap/extension-mention";
import { Extension, type Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Selection, type PluginKey } from "@tiptap/pm/state";
import { exitSuggestion } from "@tiptap/suggestion";
import type { EditorView } from "@tiptap/pm/view";
import {
  useChapterRoster,
  useMentionPickerSources,
  useMentionRoles,
} from "@repo/hooks";
import {
  titleToggleEdit,
  findMentionSpans,
  findTaskMentionSpans,
  mentionPicksIn,
  taskMentionToken,
  spacedMentionNames,
  type MentionChipTest,
  type MentionPick,
} from "@repo/validation";
import { MENTION_CHIP } from "./chip";
import { createTaskMentionSuggestion } from "./task-mention-suggestion";
import { TaskMentionNodeView } from "./task-mention-node-view";
import {
  createMentionSuggestion,
  type MentionRoleEntry,
  type MentionRosterEntry,
} from "./mention-suggestion";

/**
 * What the chat's two text editors share: the composer, and the inline editor
 * a message turns into when its author presses Edit (#2236). One recipe for
 * the `@` list and the chip it inserts, so a handle reads the same while it is
 * typed, once it is sent, and while it is edited (`components.md` §11).
 */

/**
 * The roster and roles the `@` list offers, held in refs. In a channel, only
 * its readers and the roles as it counts them (`useMentionPickerSources`,
 * #6783, #6765); the spaced names stay chapter-wide, since the text is read
 * chapter-wide. `useEditor` builds
 * its extensions once, so a plain closure would keep whichever roster had
 * loaded at first render (usually none); the suggestion reads the refs on
 * every keystroke instead and always sees the latest. Both reads are cached
 * queries, so an editor that mounts per message costs no request.
 */
export function useMentionSourceRefs(channelId?: string | null): {
  rosterRef: MutableRefObject<MentionRosterEntry[]>;
  rolesRef: MutableRefObject<MentionRoleEntry[]>;
  /**
   * The chapter's names with a space in them (`spacedMentionNames`), which a
   * reader of the text needs to tell `@Frapp` from a member whose name
   * starts with it (`askMentionQuestion`). For render, where a ref can't be
   * read.
   */
  spacedNames: readonly string[];
} {
  const chapterRoster = useChapterRoster();
  const mentionRoles = useMentionRoles();
  const picker = useMentionPickerSources(channelId);
  const rosterRef = useRef<MentionRosterEntry[]>([]);
  useEffect(() => {
    rosterRef.current = picker.members ?? [];
  }, [picker.members]);
  const rolesRef = useRef<MentionRoleEntry[]>([]);
  useEffect(() => {
    rolesRef.current = picker.roles ?? [];
  }, [picker.roles]);
  const spacedNames = useMemo(
    () =>
      spacedMentionNames(
        chapterRoster.data ?? [],
        (mentionRoles.data ?? []).map((role) => role.name),
      ),
    [chapterRoster.data, mentionRoles.data],
  );
  return { rosterRef, rolesRef, spacedNames };
}

/**
 * StarterKit cut down to what a message body is: plain text with line breaks.
 * What an editor sends is `getText`, which keeps no structure and no marks, so
 * anything StarterKit would turn typing into was dropped before it reached the
 * wire: `- ` became a list and lost its dash, `**urgent**` became bold and
 * lost its stars, `` `npm ci` `` lost its backticks. With them off, what a
 * member types is what is sent, the way a plain textarea did it.
 */
export function chatTextKit() {
  return StarterKit.configure({
    heading: false,
    bulletList: false,
    orderedList: false,
    listItem: false,
    listKeymap: false,
    blockquote: false,
    codeBlock: false,
    horizontalRule: false,
    bold: false,
    italic: false,
    strike: false,
    code: false,
    underline: false,
    link: false,
  });
}

/**
 * Pasted plain text as one run of text and hard breaks, the shape
 * `buildEditDoc` builds. ProseMirror's own parser makes a paragraph per line
 * (and folds blank lines away), and `getText` joins paragraphs with a blank
 * line, so a pasted two-line note came back with a line that was never there.
 */
export function pasteAsLines(text: string, view: EditorView): Slice {
  const { schema } = view.state;
  const inline = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .flatMap((line, index) => [
      ...(index > 0 ? [schema.nodes.hardBreak!.create()] : []),
      ...(line.length > 0 ? [schema.text(line)] : []),
    ]);
  return new Slice(
    Fragment.from(schema.nodes.paragraph!.create(null, inline)),
    1,
    1,
  );
}

/**
 * Makes the line the cursor is on a title (#6415), or plain again, by the
 * rule the phone's composer applies too (`titleToggleEdit` in
 * `@repo/validation`): `# ` goes in at the line's start, or a title's `#`s
 * come off. The Title control and the slash palette's Title row both run it.
 * A line here is the run between hard breaks (Shift+Enter), the line the
 * renderers make a title of; a selection across lines titles the line it
 * starts on, and Select all titles the first. `level` is the size, `#` by
 * default; `append` is text to add at the line's end (the words typed after
 * a title command in the palette).
 */
export function toggleTitleLine(
  editor: Editor,
  level: 1 | 2 | 3 = 1,
  append = "",
): void {
  const { state } = editor;
  // Select all puts `$from` on the document, not in its paragraph.
  const { $from } = state.selection.$from.parent.isTextblock
    ? state.selection
    : Selection.atStart(state.doc);
  const block = $from.parent;
  const blockStart = $from.start();
  // The cursor's line: from just after the last hard break before it to the
  // next hard break or the block's end.
  let lineStart = blockStart;
  let lineEnd = $from.end();
  block.forEach((child, offset) => {
    if (child.type.name !== "hardBreak") return;
    const at = blockStart + offset;
    if (at < $from.pos) lineStart = at + child.nodeSize;
    else if (at < lineEnd) lineEnd = at;
  });
  // A mention or other leaf reads as a character that is neither `#` nor a
  // blank, so it ends the marks the way its text would.
  const line = state.doc.textBetween(lineStart, lineEnd, "\n", "\uFFFC");
  const { remove, insert } = titleToggleEdit(line, level);
  const chain = editor.chain().focus();
  // The line's end first, so the edits at its start don't move it.
  if (append) chain.insertContentAt(lineEnd, append);
  if (remove > 0)
    chain.deleteRange({ from: lineStart, to: lineStart + remove });
  if (insert) chain.insertContentAt(lineStart, insert);
  chain.run();
}

/**
 * The text an editor sends. A paragraph boundary counts as one line break, the
 * same as a hard break: the only paragraphs these editors hold come from
 * pasted HTML, and `getText`'s default blank line between them would add a
 * line the member never saw.
 */
export function chatText(editor: Pick<Editor, "getText">): string {
  return editor.getText({ blockSeparator: "\n" });
}

/**
 * The `@` extension: the timeline's own chip (`chip.ts`), not a second
 * recipe, and the shared member-then-role list. The suggestion reads the refs
 * only from keystroke callbacks, never during render.
 */
export function chatMentionExtension(
  rosterRef: MutableRefObject<MentionRosterEntry[]>,
  rolesRef: MutableRefObject<MentionRoleEntry[]>,
  options: {
    onlyOnceTyped?: boolean;
    /** Offers Frapp in the list while it reads true (#4713). */
    askRef?: { current: boolean };
    /**
     * Where the list mounts: a selector for the modal the editor sits in
     * (#6525), so the list is inside it. A modal blocks the pointer
     * everywhere outside its content and closes on a press there, so a list
     * on `document.body` (the default) can't be clicked and closes the modal.
     */
    container?: string;
    /** The list's plugin key, for `closeMentionList`. */
    pluginKey?: PluginKey;
  } = {},
) {
  const suggestion = createMentionSuggestion(
    rosterRef,
    rolesRef,
    options.askRef,
  );
  if (options.container) suggestion.container = options.container;
  if (options.pluginKey) suggestion.pluginKey = options.pluginKey;
  if (options.onlyOnceTyped) {
    // An edit opens with the caret at the end of the message, so one that
    // ends in an `@token` the row left as text ("hey @shawn") would pop the
    // list over the message before a key was pressed, and Enter would pick a
    // name instead of saving. The list waits for the member's first change to
    // the text; loading the message, or a newer copy of it, isn't one
    // (`preventUpdate`). Discord's edit box behaves the same, and so does
    // mobile's (`chat-composer.tsx`).
    let typed = false;
    suggestion.shouldShow = ({ transaction }) => {
      if (
        !typed &&
        transaction.docChanged &&
        !transaction.getMeta("preventUpdate")
      ) {
        typed = true;
      }
      return typed;
    };
  }
  return PickedMention.configure({
    HTMLAttributes: { class: MENTION_CHIP },
    suggestion,
  });
}

/**
 * Close the editor's `@` list if it is open, and say whether it was: for a
 * host that hears Escape before the editor does, as a modal does (#6525).
 * `pluginKey` is the one given to `chatMentionExtension`.
 */
export function closeMentionList(
  editor: Pick<Editor, "state" | "view" | "isDestroyed"> | null,
  pluginKey: PluginKey,
): boolean {
  if (!editor || editor.isDestroyed) return false;
  const state = pluginKey.getState(editor.state) as
    { active?: boolean } | undefined;
  if (!state?.active) return false;
  exitSuggestion(editor.view, pluginKey);
  return true;
}

/**
 * The mention node, plus the picked member's id (#3835). A pick from the `@`
 * list spreads its row onto the node's attributes, so a member row's
 * `memberId` lands here and a role row's `null` does; a chip loaded for an
 * edit (`buildEditDoc`) carries none. Kept in the DOM as `data-member-id` so
 * copying a chip within the editor keeps it.
 */
const PickedMention = Mention.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      memberId: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute("data-member-id"),
        renderHTML: (attributes: { memberId?: string | null }) =>
          attributes.memberId ? { "data-member-id": attributes.memberId } : {},
      },
    };
  },
});

/**
 * The `+` task mention (#6485, `spec/behavior/chat/README.md` § Mentioning a
 * task): a node of its own beside `mention`, so it never rides `@`'s picks.
 * It draws the task chip (`TaskMentionNodeView`, the timeline's own chip
 * without its link) and writes the task's address, `taskMentionToken(id)`,
 * into the text the editor sends, so `getText` is the body as it is stored.
 * `label` is the title as picked, which the chip shows until its read lands.
 * Backspace over it gives back the `+`, as Backspace over `@Name` gives `@`.
 */
const TaskMention = Mention.extend({
  name: "taskMention",
  renderText({ node }) {
    const id: unknown = node.attrs.id;
    return typeof id === "string" && id ? taskMentionToken(id) : "";
  },
  addNodeView() {
    return ReactNodeViewRenderer(TaskMentionNodeView, { as: "span" });
  },
});

/**
 * The task node with its `+` search. `enabledRef` reads true while the
 * chapter has Tasks on (and its modules are known); while false, `+` opens
 * nothing. The node itself is always there, so a draft or a message holding a
 * task's address opens with its chip either way.
 */
export function chatTaskMentionExtension(
  enabledRef: { current: boolean } = { current: false },
) {
  return TaskMention.configure({
    suggestion: createTaskMentionSuggestion(enabledRef),
  });
}

/**
 * The picks of each channel's unsent draft, for this tab (#3835). The draft
 * itself is saved as text (`useChannelDraft`), so a composer rebuilt from it,
 * after a channel switch remounts it, has chips with no member ids. These are
 * the ids it had. Gone on a reload, when the draft sends as names.
 */
const draftPicks = new Map<string, MentionPick[]>();

/**
 * The picks a composer's text writes: those on its own chips first, then the
 * ones its channel's draft held before it was rebuilt from text. Remembered
 * for the channel, so a remount finds them.
 */
export function composerMentionPicks(
  channelId: string,
  editor: Pick<Editor, "getText"> & Partial<Pick<Editor, "state">>,
): MentionPick[] {
  const picks = mentionPicksIn(chatText(editor), [
    ...editorMentionPicks(editor),
    ...(draftPicks.get(channelId) ?? []),
  ]);
  if (picks.length > 0) draftPicks.set(channelId, picks);
  else draftPicks.delete(channelId);
  return picks;
}

/**
 * The members picked into the editor's text (#3835): each mention node that
 * carries a member's id, as the send's `mention_picks`, keeping only those
 * the text still writes. The body stays `@Name`; the id beside it is what
 * stops a stale name from reaching a different member.
 */
export function editorMentionPicks(
  editor: Pick<Editor, "getText"> & Partial<Pick<Editor, "state">>,
): MentionPick[] {
  const picks: MentionPick[] = [];
  editor.state?.doc.descendants((node) => {
    if (node.type.name !== "mention") return;
    const memberId: unknown = node.attrs.memberId;
    const label: unknown = node.attrs.label;
    if (typeof memberId === "string" && memberId && typeof label === "string") {
      picks.push({ user_id: memberId, label });
    }
  });
  return mentionPicksIn(chatText(editor), picks);
}

/**
 * Bind `keys` to the handlers in `handlersRef` as a Tiptap extension, so a
 * key reads ProseMirror's own state (an IME composition included) instead of
 * a flaky DOM keydown, and the latest handler runs without re-binding. A
 * handler returns `true` when it took the key. The `@` list's own keys come
 * first: the Mention extension outranks this one, so Enter picks a name and
 * Escape closes the list while it is open.
 */
export function createKeymap(
  name: string,
  handlersRef: { current: Partial<Record<"Enter" | "Escape", () => void>> },
) {
  return Extension.create({
    name,
    addKeyboardShortcuts() {
      const bind = (key: "Enter" | "Escape") => () => {
        const handler = handlersRef.current[key];
        if (!handler) return false;
        handler();
        return true;
      };
      return { Enter: bind("Enter"), Escape: bind("Escape") };
    },
  });
}

/**
 * A sent message as the inline editor's document: one paragraph, each line
 * break a hard break, and each `@`-token the row paints as a chip (`chips`,
 * from `useMentionChips`) a mention node that writes itself back as the same
 * `@token`. So the body round-trips exactly: `getText` gives back the string
 * the server holds, plus whatever the member changed, and mentions stay the
 * chips they were in the row instead of dropping to raw text the moment Edit
 * is pressed (#2236).
 *
 * Hard breaks rather than a paragraph per line: `getText` joins paragraphs
 * with a blank line, so a two-line message would come back as three.
 */
export function buildEditDoc(
  text: string,
  chips?: MentionChipTest | ((token: string) => boolean),
): JSONContent {
  const content: JSONContent[] = [];
  const names = chips && "names" in chips ? chips.names : [];
  text.split("\n").forEach((line, index) => {
    if (index > 0) content.push({ type: "hardBreak" });
    // Each task's address a task chip (#6485), and each `@` the row chips a
    // mention, in the order they sit in the line.
    const spans: Array<
      { start: number; end: number } & (
        { kind: "mention"; token: string } | { kind: "task"; taskId: string }
      )
    > = [
      ...findTaskMentionSpans(line).map((span) => ({
        kind: "task" as const,
        ...span,
      })),
      ...(chips ? findMentionSpans(line, { names, accept: chips }) : []).map(
        (span) => ({ kind: "mention" as const, ...span }),
      ),
    ].sort((a, b) => a.start - b.start);
    let at = 0;
    for (const span of spans) {
      if (span.start < at) continue;
      if (span.start > at) {
        content.push({ type: "text", text: line.slice(at, span.start) });
      }
      content.push(
        span.kind === "task"
          ? {
              type: "taskMention",
              attrs: { id: span.taskId, mentionSuggestionChar: "+" },
            }
          : {
              type: "mention",
              attrs: { id: span.token, label: span.token },
            },
      );
      at = span.end;
    }
    if (at < line.length) content.push({ type: "text", text: line.slice(at) });
  });
  return {
    type: "doc",
    content: [
      content.length > 0
        ? { type: "paragraph", content }
        : { type: "paragraph" },
    ],
  };
}
