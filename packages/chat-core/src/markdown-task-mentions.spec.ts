import { describe, expect, it } from "vitest";
import { taskMentionToken } from "@repo/validation";
import { MESSAGE_RENDER_ELEMENTS, remarkTaskMentions } from "./markdown";

interface Node {
  type: string;
  value?: string;
  url?: string;
  children?: Node[];
  data?: unknown;
}

const ID = "0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f";
const TOKEN = taskMentionToken(ID);
const text = (value: string): Node => ({ type: "text", value });
const chip = {
  type: "taskMention",
  children: [text("a task")],
  data: {
    hName: "data",
    hProperties: { value: ID, "data-task-mention": ID },
  },
};
const run = (children: Node[]): Node[] => {
  const paragraph: Node = { type: "paragraph", children };
  remarkTaskMentions()({ type: "root", children: [paragraph] } as never);
  return paragraph.children!;
};

describe("remarkTaskMentions", () => {
  it("splits a token out of prose into the chip element", () => {
    expect(run([text(`please ${TOKEN} today`)])).toEqual([
      text("please "),
      chip,
      text(" today"),
    ]);
  });

  it("reads an autolink of exactly a token as the same mention", () => {
    expect(
      run([{ type: "link", url: TOKEN, children: [text(TOKEN)] }]),
    ).toEqual([chip]);
  });

  it("leaves a labelled link, code and a token with more after it alone", () => {
    const labelled = { type: "link", url: TOKEN, children: [text("this")] };
    expect(run([labelled])).toEqual([labelled]);
    const code = { type: "inlineCode", value: TOKEN };
    expect(run([code])).toEqual([code]);
    expect(run([text(`${TOKEN}&view=all`)])).toEqual([
      text(`${TOKEN}&view=all`),
    ]);
  });

  it("hands a text node with no token back as it is, position and all", () => {
    const plain = {
      ...text("no tasks here"),
      position: { start: { offset: 0 } },
    };
    const [out] = run([plain as Node]);
    expect(out).toBe(plain);
  });

  it("reaches inside emphasis", () => {
    const strong: Node = { type: "strong", children: [text(TOKEN)] };
    run([strong]);
    expect(strong.children).toEqual([chip]);
  });

  it("never carries a title or the address in the element's text", () => {
    const [node] = run([text(TOKEN)]);
    expect(JSON.stringify(node)).not.toContain("https://");
  });

  it("is allowed through the render allowlist", () => {
    expect(MESSAGE_RENDER_ELEMENTS).toContain("data");
  });
});
