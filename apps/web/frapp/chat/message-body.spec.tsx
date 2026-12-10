import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./record-pill", () => ({
  RecordPill: ({ kind, id }: { kind: string; id: string }) => (
    <span data-pill={kind}>{id}</span>
  ),
}));

import { MessageBody } from "./message-body";

/**
 * A message's words in the new look (#6450). Emoji in them draw as Noto's
 * images (#6735), except inside code, which shows what was typed.
 */
afterEach(cleanup);

const noChips = () => false;

function body(content: string) {
  return render(<MessageBody content={content} chips={noChips} />).container;
}

describe("MessageBody", () => {
  it("draws each emoji in the words as its image, keeping the words", () => {
    const container = body("**nice** 🎉 see you at 7 👍🏽");
    const images = [...container.querySelectorAll("img")].map((img) =>
      img.getAttribute("src"),
    );
    expect(images).toEqual([
      "/emoji/16.0.0/1f389.png",
      "/emoji/16.0.0/1f44d-1f3fd.png",
    ]);
    expect(container.textContent).toBe("nice 🎉 see you at 7 👍🏽");
    expect(container.querySelector("strong")?.textContent).toBe("nice");
  });

  it("leaves emoji in code as typed", () => {
    const container = body("run `echo 🎉`");
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("code")?.textContent).toBe("echo 🎉");
  });

  it("draws an emoji inside a link", () => {
    const container = body("[party 🎉](https://example.com)");
    expect(container.querySelector("a img")).not.toBeNull();
  });
});

describe("a Frapp link in the words (#7609)", () => {
  const ID = "11111111-2222-4333-8444-555555555555";

  it("opens this dashboard's own link in the same window", () => {
    const own = `${window.location.origin}/members?member=${ID}`;
    const link = body(`see [them](${own})`).querySelector("a");
    expect(link?.getAttribute("href")).toBe(`/members?member=${ID}`);
    expect(link?.getAttribute("target")).toBeNull();
  });

  it("keeps a same-origin route that is no dashboard page an ordinary link", () => {
    const callback = `${window.location.origin}/auth/callback?code=x`;
    const link = body(`[x](${callback})`).querySelector("a");
    expect(link?.getAttribute("href")).toBe(callback);
    expect(link?.getAttribute("target")).toBe("_blank");
  });

  it("keeps a new tab for any other site", () => {
    const link = body("[x](https://example.com/a)").querySelector("a");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("draws this dashboard's own document address as the document's pill", () => {
    const own = `${window.location.origin}/documents?document=${ID}`;
    const container = body(`the doc ${own} here`);
    expect(container.querySelector('[data-pill="document"]')?.textContent).toBe(
      ID,
    );
    expect(container.querySelector("a")).toBeNull();
  });
});
