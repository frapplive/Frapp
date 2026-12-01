/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { chatText, chatTextKit, toggleTitleLine } from "./chat-editor";

// Every editor a test builds, so none outlives it: an undestroyed one's
// DOM observer fires after jsdom is torn down ("document is not defined").
const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

/** An editor holding `lines` as one paragraph of hard-broken lines, as the composer's do. */
function editorWith(lines: string[]): Editor {
  const content = lines.flatMap((line, index) => [
    ...(index > 0 ? [{ type: "hardBreak" }] : []),
    ...(line ? [{ type: "text", text: line }] : []),
  ]);
  const editor = new Editor({
    extensions: [chatTextKit()],
    content: { type: "doc", content: [{ type: "paragraph", content }] },
  });
  editors.push(editor);
  return editor;
}

describe("toggleTitleLine (#6415)", () => {
  it("starts a title in an empty composer", () => {
    const ed = editorWith([]);
    toggleTitleLine(ed);
    expect(chatText(ed)).toBe("# ");
  });

  it("makes the cursor's line a title, and only that line", () => {
    const ed = editorWith(["hey all", "Agenda", "dues"]);
    // Inside "Agenda": past "hey all" (1 + 7) and its break.
    ed.commands.setTextSelection(11);
    toggleTitleLine(ed);
    expect(chatText(ed)).toBe("hey all\n# Agenda\ndues");
  });

  it("titles the first line under Select all, inside its paragraph", () => {
    const ed = editorWith(["hello", "there"]);
    ed.commands.selectAll();
    toggleTitleLine(ed);
    expect(chatText(ed)).toBe("# hello\nthere");
    ed.commands.selectAll();
    toggleTitleLine(ed);
    expect(chatText(ed)).toBe("hello\nthere");
  });

  it("reads the whole line, so an indented title or a deeper heading toggles right", () => {
    const ed = editorWith(["  ## Agenda"]);
    ed.commands.setTextSelection(3);
    toggleTitleLine(ed);
    expect(chatText(ed)).toBe("# Agenda");
    const deeper = editorWith(["#### Small"]);
    deeper.commands.setTextSelection(3);
    toggleTitleLine(deeper);
    expect(chatText(deeper)).toBe("# Small");
  });

  it("takes a title's marks off when it is already the size asked for", () => {
    const ed = editorWith(["## Agenda"]);
    ed.commands.setTextSelection(5);
    toggleTitleLine(ed, 2);
    expect(chatText(ed)).toBe("Agenda");
  });
});
