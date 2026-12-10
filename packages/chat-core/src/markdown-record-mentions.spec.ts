import { describe, expect, it } from "vitest";
import { recordMentionToken, taskMentionToken } from "@repo/validation";
import {
  MESSAGE_RENDER_ELEMENTS,
  remarkRecordMentions,
  remarkTaskMentions,
} from "./markdown";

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
  type: "recordMention",
  children: [text("a task")],
  data: {
    hName: "data",
    hProperties: {
      value: ID,
      "data-record-mention": "task",
      "data-task-mention": ID,
    },
  },
};
const pill = (kind: "event" | "document", words: string) => ({
  type: "recordMention",
  children: [text(words)],
  data: {
    hName: "data",
    hProperties: { value: ID, "data-record-mention": kind },
  },
});
const EVENT = recordMentionToken("event", ID);
const DOCUMENT = recordMentionToken("document", ID);
const runAll = (children: Node[]): Node[] => {
  const paragraph: Node = { type: "paragraph", children };
  remarkRecordMentions()({ type: "root", children: [paragraph] } as never);
  return paragraph.children!;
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

describe("remarkRecordMentions", () => {
  it("lifts a task, an event and a document, each with its kind and hidden word", () => {
    expect(
      runAll([text(`see ${EVENT} and ${TOKEN} with ${DOCUMENT}.`)]),
    ).toEqual([
      text("see "),
      pill("event", "an event"),
      text(" and "),
      chip,
      text(" with "),
      pill("document", "a document"),
      text("."),
    ]);
  });

  it("reads an autolink of exactly an event's token as the same mention", () => {
    expect(
      runAll([{ type: "link", url: EVENT, children: [text(EVENT)] }]),
    ).toEqual([pill("event", "an event")]);
  });

  it("leaves a labelled link and an address with more parameters as they are", () => {
    const labelled = {
      type: "link",
      url: DOCUMENT,
      children: [text("the policy")],
    };
    expect(runAll([labelled])).toEqual([labelled]);
    expect(runAll([text(`${EVENT}&edit=1`)])).toEqual([
      text(`${EVENT}&edit=1`),
    ]);
  });
});

describe("remarkTaskMentions, for the legacy renderers", () => {
  it("leaves an event's and a document's address as written", () => {
    expect(run([text(`${EVENT} ${TOKEN} ${DOCUMENT}`)])).toEqual([
      text(`${EVENT} `),
      chip,
      text(` ${DOCUMENT}`),
    ]);
  });
});

describe("the reader's own origin (#7609)", () => {
  const STAGING = "https://app.staging.frapp.live";
  const own = `${STAGING}/documents?document=${ID}`;
  const paragraph = (): Node => ({
    type: "root",
    children: [{ type: "paragraph", children: [text(`see ${own}`)] }],
  });

  it("lifts a token on the given origin, as well as production's", () => {
    const tree = paragraph();
    remarkRecordMentions({ origins: [STAGING] })(tree as never);
    expect(tree.children?.[0]?.children).toEqual([
      text("see "),
      pill("document", "a document"),
    ]);
  });

  it("leaves it a link's text without that origin", () => {
    const tree = paragraph();
    remarkRecordMentions()(tree as never);
    expect(tree.children?.[0]?.children).toEqual([text(`see ${own}`)]);
  });
});
