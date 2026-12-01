import { describe, it, expect } from "vitest";
import { Editor } from "@tiptap/core";
import { taskMentionToken } from "@repo/validation";
import {
  buildEditDoc,
  chatTaskMentionExtension,
  chatText,
  chatTextKit,
} from "./chat-editor";
import {
  createTaskMentionSuggestion,
  findTaskSuggestionMatch,
} from "./task-mention-suggestion";

const TASK = "0f8fad5b-d9cb-469f-a165-70867728950e";

// Tiptap's view draws nothing into jsdom here (see composer.spec), so the
// document and the matcher are tested on a headless `Editor`.
function headless(text: string, enabled = true) {
  return new Editor({
    extensions: [chatTextKit(), chatTaskMentionExtension({ current: enabled })],
    content: buildEditDoc(text),
  });
}

/** The `+` search the caret at the end of `text` sits in, if any. */
function matchAtEnd(text: string) {
  const editor = headless(text);
  const $position = editor.state.doc.resolve(editor.state.doc.content.size - 1);
  const match = findTaskSuggestionMatch({ $position });
  editor.destroy();
  return match;
}

describe("the + task search's trigger (#6485)", () => {
  it("opens on a bare + at the start or after a space", () => {
    expect(matchAtEnd("+")).toMatchObject({ query: "", text: "+" });
    expect(matchAtEnd("can you do +")).toMatchObject({ query: "" });
  });

  it("keeps a title with spaces as its query", () => {
    expect(matchAtEnd("hey +book the")).toMatchObject({
      query: "book the",
      text: "+book the",
    });
  });

  it("never opens on +1, math, a+b, C++ or +$5", () => {
    for (const text of ["+1", "2 + 2", "a+b", "C++", "+$5", "+ 2"]) {
      expect(matchAtEnd(text)).toBeNull();
    }
  });

  it("opens nothing while the chapter has Tasks off", () => {
    const suggestion = createTaskMentionSuggestion({ current: false });
    const editor = headless("+book", false);
    const $position = editor.state.doc.resolve(
      editor.state.doc.content.size - 1,
    );
    expect(
      suggestion.findSuggestionMatch!({
        char: "+",
        allowSpaces: true,
        allowToIncludeChar: false,
        allowedPrefixes: [" "],
        startOfLine: false,
        $position,
      }),
    ).toBeNull();
    editor.destroy();
  });
});

describe("the task node", () => {
  it("sends a pick as the task's address, never its title", () => {
    const editor = headless("");
    editor.commands.insertContent([
      { type: "text", text: "can you " },
      {
        type: "taskMention",
        attrs: {
          id: TASK,
          label: "Book the venue",
          mentionSuggestionChar: "+",
        },
      },
      { type: "text", text: " today" },
    ]);
    expect(chatText(editor)).toBe(`can you ${taskMentionToken(TASK)} today`);
    expect(chatText(editor)).not.toContain("Book the venue");
    editor.destroy();
  });

  it("reopens a draft or an edited message holding a token as the chip", () => {
    const body = `remind ${taskMentionToken(TASK)}, thanks`;
    const doc = buildEditDoc(body);
    const nodes = doc.content?.[0]?.content ?? [];
    expect(nodes.map((node) => node.type)).toEqual([
      "text",
      "taskMention",
      "text",
    ]);
    expect(nodes[1]?.attrs?.id).toBe(TASK);
    // And gives back exactly the body, so a restored draft sends as it was.
    const editor = headless(body);
    expect(chatText(editor)).toBe(body);
    editor.destroy();
  });
});
