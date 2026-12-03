import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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
