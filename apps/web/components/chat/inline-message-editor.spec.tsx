import { createRef } from "react";
import { render } from "@testing-library/react";
import { PluginKey } from "@tiptap/pm/state";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Mention from "@tiptap/extension-mention";
import { mentionChipFilter } from "@repo/validation";
import {
  buildEditDoc,
  chatMentionExtension,
  chatText,
  chatTextKit,
  closeMentionList,
  createKeymap,
  editorMentionPicks,
  pasteAsLines,
} from "./chat-editor";

// Tiptap's ProseMirror view renders no document into jsdom here (see
// composer.spec), so the document and the keys are tested on a headless
// `Editor`, and the field the row shows on a captured `useEditor` call.
const { captured, fake } = vi.hoisted(() => ({
  captured: [] as Array<{
    extensions: Array<{ name?: string }>;
    content: unknown;
    editorProps?: { attributes?: Record<string, string> };
    onUpdate?: (props: {
      editor: { getText: (o?: unknown) => string };
    }) => void;
  }>,
  /** What the stubbed `useEditor` hands back; null is "not mounted yet". */
  fake: { current: null as unknown },
}));
vi.mock("@tiptap/react", async () => {
  const actual =
    await vi.importActual<typeof import("@tiptap/react")>("@tiptap/react");
  return {
    ...actual,
    useEditor: (options: (typeof captured)[number]) => {
      captured.push(options);
      return fake.current;
    },
    EditorContent: () => null,
  };
});
const { pickerSources } = vi.hoisted(() => ({
  /** Who the `@` list is asked to offer, by channel (#6783). */
  pickerSources: vi.fn<
    (channelId: string | null) => { members: never[]; roles: never[] }
  >(() => ({ members: [], roles: [] })),
}));
vi.mock("@repo/hooks", () => ({
  useChapterRoster: () => ({ data: [] }),
  useMentionRoles: () => ({ data: [] }),
  useMentionPickerSources: pickerSources,
}));

import {
  InlineMessageEditor,
  type InlineMessageEditorHandle,
} from "./inline-message-editor";

const PAUL = { user_id: "u-paul", display_name: "Paul Carlson" };
const SHAWN = { user_id: "u-shawn", display_name: "Shawn Lee" };

/** The row's chip test for a message that pinged Paul and Shawn. */
function chipsFor(mentioned: string[]) {
  return Object.assign(
    mentionChipFilter(mentioned, { members: [PAUL, SHAWN] }),
    { names: ["Paul Carlson", "Shawn Lee"] },
  );
}

function headless(text: string, chips?: ReturnType<typeof chipsFor>) {
  return new Editor({
    extensions: [StarterKit, Mention],
    content: buildEditDoc(text, chips),
  });
}

describe("buildEditDoc", () => {
  it("opens every mention the row chips as a chip, the spaced name whole", () => {
    const doc = buildEditDoc(
      "@Paul Carlson @shawn check the chapter structure",
      chipsFor(["u-paul", "u-shawn"]),
    );
    const nodes = doc.content?.[0]?.content ?? [];
    expect(nodes.map((node) => node.type)).toEqual([
      "mention",
      "text",
      "mention",
      "text",
    ]);
    expect(nodes[0]?.attrs).toEqual({
      id: "Paul Carlson",
      label: "Paul Carlson",
    });
    expect(nodes[2]?.attrs?.label).toBe("shawn");
  });

  it("leaves a token that pinged nobody as the text it was", () => {
    const doc = buildEditDoc("@bigsigma hi @Paul", chipsFor(["u-paul"]));
    const nodes = doc.content?.[0]?.content ?? [];
    expect(nodes.map((node) => node.type)).toEqual(["text", "mention"]);
    expect(nodes[0]?.text).toBe("@bigsigma hi ");
  });

  it("gives back exactly the body it was built from", () => {
    // `getText` is what Save sends, so a round trip that changed a character
    // would rewrite the message on every edit.
    for (const body of [
      "@Paul Carlson @shawn",
      "line one\nline two\n\nafter a blank line",
      "email paul@example.com, not a mention; @Paul is",
      "<b>not html</b> & stays",
    ]) {
      const editor = headless(body, chipsFor(["u-paul", "u-shawn"]));
      expect(editor.getText()).toBe(body);
      editor.destroy();
    }
  });

  it("keeps a composer draft's line breaks with no chip test", () => {
    // The composer restores drafts through this too: one paragraph per line
    // came back from `getText` with every line break doubled.
    const editor = headless("line one\nline two\n\nafter a blank line");
    expect(editor.getText()).toBe("line one\nline two\n\nafter a blank line");
    editor.destroy();
  });

  it("is one empty paragraph for an empty body", () => {
    expect(buildEditDoc("")).toEqual({
      type: "doc",
      content: [{ type: "paragraph" }],
    });
  });
});

describe("createKeymap", () => {
  it("runs the latest handler for Enter and Escape and leaves other keys alone", () => {
    const keys = { current: { Enter: vi.fn(), Escape: vi.fn() } };
    const editor = new Editor({
      extensions: [StarterKit, createKeymap("test-keys", keys)],
      content: "<p>hello</p>",
    });
    const press = (key: string, shiftKey = false) =>
      editor.view.someProp("handleKeyDown", (handler) =>
        handler(editor.view, new KeyboardEvent("keydown", { key, shiftKey })),
      );

    expect(press("Enter")).toBe(true);
    expect(keys.current.Enter).toHaveBeenCalledTimes(1);
    // Replaced without rebuilding the editor: the keymap reads the ref.
    const later = vi.fn();
    keys.current = { Enter: later, Escape: keys.current.Escape };
    press("Enter");
    expect(later).toHaveBeenCalledTimes(1);
    expect(press("Escape")).toBe(true);
    expect(keys.current.Escape).toHaveBeenCalledTimes(1);
    // Shift+Enter is StarterKit's line break, not a save.
    press("Enter", true);
    expect(later).toHaveBeenCalledTimes(1);
    editor.destroy();
  });
});

describe("InlineMessageEditor", () => {
  beforeEach(() => {
    captured.length = 0;
    fake.current = null;
  });

  it("is a named, growing text field on the body's type, with the composer's @ list", () => {
    render(
      <InlineMessageEditor
        channelId="chan-1"
        value="@Paul Carlson hi"
        chips={chipsFor(["u-paul"])}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const options = captured.at(-1)!;
    const attributes = options.editorProps?.attributes ?? {};
    expect(attributes["aria-label"]).toBe("Edit message");
    expect(attributes.role).toBe("textbox");
    // Grows with the draft up to its cap, on the body's 25px line
    // box so the draft wraps near where the message wrapped.
    expect(attributes.class).toContain("leading-[25px]");
    expect(attributes.class).toContain("max-h-40");
    // The shared focus recipe, whose border swap carries the 3:1 contrast.
    expect(attributes.class).toContain("focus-visible:border-accent-text");
    expect(options.extensions.map((extension) => extension.name)).toContain(
      "mention",
    );
    // The `@` list offers this channel's readers, not the chapter (#6783).
    expect(pickerSources).toHaveBeenCalledWith("chan-1");
    // The row's chips open as chips.
    expect(JSON.stringify(options.content)).toContain('"type":"mention"');
    // Not the Forward dialog's options: no placeholder, focus on open.
    expect(options.extensions.map((extension) => extension.name)).not.toContain(
      "placeholder",
    );
  });

  it("takes a label, a placeholder and no autofocus for a host like Forward's (#6525)", () => {
    render(
      <InlineMessageEditor
        channelId="chan-1"
        value=""
        ariaLabel="Add a message (optional)"
        placeholder="Add a message (optional)"
        autoFocus={false}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const options = captured.at(-1)! as (typeof captured)[number] & {
      autofocus?: unknown;
    };
    expect(options.editorProps?.attributes?.["aria-label"]).toBe(
      "Add a message (optional)",
    );
    expect(options.editorProps?.attributes?.class).toContain(
      "chat-composer-editor",
    );
    expect(options.extensions.map((extension) => extension.name)).toContain(
      "placeholder",
    );
    expect(options.autofocus).toBe(false);
  });

  it("mounts its @ list in the host's modal and closes an open list through its handle (#6525)", () => {
    const ref = createRef<InlineMessageEditorHandle>();
    const props = {
      value: "hi ",
      mentionContainer: "[data-spec-modal]",
      onChange: vi.fn(),
      onSave: vi.fn(),
      onCancel: vi.fn(),
    };
    const { rerender } = render(
      <InlineMessageEditor channelId="chan-1" ref={ref} {...props} />,
    );
    const mention = captured
      .at(-1)!
      .extensions.find(
        (extension) => extension.name === "mention",
      ) as unknown as {
      options: { suggestion: Record<string, unknown> };
    };
    expect(mention.options.suggestion.container).toBe("[data-spec-modal]");
    // A real editor from the extensions the component built, with the list's
    // drawing stubbed (jsdom draws no popup), handed back by `useEditor`.
    const started = vi.fn();
    const configured = (
      mention as unknown as {
        configure: (o: unknown) => unknown;
      }
    ).configure({
      suggestion: {
        ...mention.options.suggestion,
        render: () => ({ onStart: started }),
      },
    });
    const editor = new Editor({
      extensions: [chatTextKit(), configured as never],
      content: buildEditDoc("hi "),
    });
    fake.current = Object.assign(editor, { setEditable: vi.fn() });
    rerender(<InlineMessageEditor channelId="chan-1" ref={ref} {...props} />);
    editor.commands.focus("end");
    expect(ref.current!.closeMentionList()).toBe(false);
    editor.commands.insertContent("@sh");
    expect(started).toHaveBeenCalledTimes(1);
    // The handle's key is the list's: it finds the list open and closes it.
    expect(ref.current!.closeMentionList()).toBe(true);
    expect(ref.current!.closeMentionList()).toBe(false);
    editor.destroy();
  });

  it("reports what the member typed, as the text Save sends", () => {
    const onChange = vi.fn();
    render(
      <InlineMessageEditor
        channelId="chan-1"
        value="hi"
        onChange={onChange}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const getText = vi.fn(() => "hi there");
    captured.at(-1)!.onUpdate!({ editor: { getText } });
    expect(onChange).toHaveBeenCalledWith("hi there", []);
    // A paragraph boundary is one line break, the same as a hard break.
    expect(getText).toHaveBeenCalledWith({ blockSeparator: "\n" });
  });

  it("loads a newer copy of the message, and opening it is not an edit", () => {
    const editor = {
      commands: { setContent: vi.fn(), focus: vi.fn() },
      setEditable: vi.fn(),
    };
    fake.current = editor;
    const props = {
      onChange: vi.fn(),
      onSave: vi.fn(),
      onCancel: vi.fn(),
    };
    const { rerender } = render(
      <InlineMessageEditor
        channelId="chan-1"
        value="old"
        resetKey={0}
        {...props}
      />,
    );
    // An update event here would mark the edit dirty before a keystroke and
    // stop the newer copy below from ever loading.
    expect(editor.setEditable).toHaveBeenCalledWith(true, false);
    expect(editor.commands.setContent).not.toHaveBeenCalled();

    rerender(
      <InlineMessageEditor
        channelId="chan-1"
        value="new"
        resetKey={1}
        {...props}
      />,
    );
    expect(editor.commands.setContent).toHaveBeenCalledWith(
      buildEditDoc("new"),
      {
        emitUpdate: false,
      },
    );
  });
});

describe("chatTextKit", () => {
  it("sends what was typed: no markdown shortcut eats its markers", () => {
    const editor = new Editor({
      extensions: [chatTextKit()],
      content: "<p></p>",
    });
    // Each of these is an input rule in a full StarterKit, which turns the
    // text into a mark or a block and drops the characters `getText` sends.
    for (const typed of [
      "**urgent**",
      "`npm ci`",
      "~~x~~",
      "- item",
      "# title",
    ]) {
      editor.commands.setContent("<p></p>");
      for (const char of typed) {
        const { from, to } = editor.state.selection;
        // What a keystroke does: input rules first, then plain insertion.
        const handled = editor.view.someProp("handleTextInput", (handler) =>
          handler(editor.view, from, to, char, () =>
            editor.state.tr.insertText(char, from, to),
          ),
        );
        if (!handled) editor.commands.insertContent(char);
      }
      expect(chatText(editor)).toBe(typed);
    }
    editor.destroy();
  });
});

describe("pasteAsLines", () => {
  it("pastes lines as hard breaks, keeping blank lines, never doubling", () => {
    const editor = new Editor({
      extensions: [chatTextKit()],
      content: "<p></p>",
    });
    const slice = pasteAsLines("line one\r\nline two\n\nafter", editor.view);
    editor.view.dispatch(editor.state.tr.replaceSelection(slice));
    expect(chatText(editor)).toBe("line one\nline two\n\nafter");
    editor.destroy();
  });
});

describe("chatMentionExtension onlyOnceTyped", () => {
  function opened(onlyOnceTyped: boolean) {
    const started = vi.fn();
    const roster = {
      current: [
        { user_id: "u-shawn", display_name: "Shawn Lee", avatar_url: null },
      ],
    };
    const extension = chatMentionExtension(
      roster,
      { current: [] },
      { onlyOnceTyped },
    );
    const original = extension.options.suggestion.render;
    const configured = extension.configure({
      suggestion: {
        ...extension.options.suggestion,
        render: () => ({ ...original?.(), onStart: started }),
      },
    });
    const editor = new Editor({
      extensions: [chatTextKit(), configured],
      content: buildEditDoc("hey @shawn"),
    });
    editor.commands.focus("end");
    const beforeTyping = started.mock.calls.length;
    editor.commands.insertContent("x");
    const afterTyping = started.mock.calls.length;
    editor.destroy();
    return { beforeTyping, afterTyping };
  }

  it("keeps the list shut on a message ending in @text until the member types", () => {
    expect(opened(true)).toEqual({ beforeTyping: 0, afterTyping: 1 });
    // The composer's list opens on the caret alone, as before.
    expect(opened(false).beforeTyping).toBe(1);
  });
});

describe("closeMentionList (#6525)", () => {
  it("closes an open list and says so, and says no when none is open", () => {
    const pluginKey = new PluginKey("spec-mention");
    const started = vi.fn();
    const exited = vi.fn();
    const extension = chatMentionExtension(
      { current: [] },
      { current: [] },
      { pluginKey, container: "[data-spec-modal]" },
    );
    expect(extension.options.suggestion.container).toBe("[data-spec-modal]");
    const configured = extension.configure({
      suggestion: {
        ...extension.options.suggestion,
        render: () => ({ onStart: started, onExit: exited }),
      },
    });
    const editor = new Editor({
      extensions: [chatTextKit(), configured],
      content: buildEditDoc("hi "),
    });
    editor.commands.focus("end");
    expect(closeMentionList(editor, pluginKey)).toBe(false);
    editor.commands.insertContent("@sh");
    expect(started).toHaveBeenCalledTimes(1);
    expect(closeMentionList(editor, pluginKey)).toBe(true);
    expect(exited).toHaveBeenCalledTimes(1);
    expect(closeMentionList(editor, pluginKey)).toBe(false);
    editor.destroy();
    expect(closeMentionList(editor, pluginKey)).toBe(false);
  });
});

describe("editorMentionPicks (#3835)", () => {
  function withExtension(content: unknown) {
    return new Editor({
      extensions: [
        StarterKit,
        chatMentionExtension({ current: [] }, { current: [] }),
      ],
      content: content as never,
    });
  }

  it("reads each picked member's id off the node the @ list inserted", () => {
    const editor = withExtension({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "ask " },
            // What a member row's pick inserts: its row spread onto attrs.
            {
              type: "mention",
              attrs: {
                id: "u-paul",
                label: "Paul Carlson",
                memberId: "u-paul",
              },
            },
            { type: "text", text: " and " },
            // A role row's pick carries no member id.
            { type: "mention", attrs: { id: "r-1", label: "Officers" } },
          ],
        },
      ],
    });
    expect(chatText(editor)).toBe("ask @Paul Carlson and @Officers");
    expect(editorMentionPicks(editor)).toEqual([
      { user_id: "u-paul", label: "Paul Carlson" },
    ]);
  });

  it("finds none on a message opened for an edit, whose chips the server already holds picks for", () => {
    const editor = withExtension(
      buildEditDoc("@Paul Carlson hi", chipsFor(["u-paul"])),
    );
    expect(editorMentionPicks(editor)).toEqual([]);
  });
});
