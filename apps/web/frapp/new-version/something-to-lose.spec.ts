import { afterEach, describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";
import { somethingToLose } from "./something-to-lose";

const held = { draft: false };
countsAsUnsaved(() => held.draft);

const lose = (client = new QueryClient()) => somethingToLose(client);

afterEach(() => {
  held.draft = false;
  document.body.innerHTML = "";
});

describe("somethingToLose", () => {
  it("is false on a page left as it opened", () => {
    document.body.innerHTML =
      '<input type="text"><input type="checkbox" value="on" checked><input type="text" value="link" readonly><textarea></textarea><div contenteditable="true"></div>';
    expect(lose()).toBe(false);
  });

  it.each([
    ["a field with words", '<input type="text" value="Dues">'],
    ["a search", '<input type="search" value="minutes">'],
    ["a message being written", "<textarea>On my</textarea>"],
    ["an open dialog", '<div role="dialog"></div>'],
    ["an open question", '<div role="alertdialog"></div>'],
  ])("holds for %s", (_what, html) => {
    document.body.innerHTML = html;
    expect(lose()).toBe(true);
  });

  it("holds for a draft or a form some other page keeps", () => {
    held.draft = true;
    expect(lose()).toBe(true);
  });

  it("holds for anything that warns before the tab closes, and asks nobody", () => {
    const warn = (event: Event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    expect(lose()).toBe(true);
    window.removeEventListener("beforeunload", warn);
    expect(lose()).toBe(false);
  });

  it("holds while a change is being sent", async () => {
    const client = new QueryClient();
    let finish = () => {};
    const saving = client
      .getMutationCache()
      .build(client, {
        mutationFn: () => new Promise<void>((done) => (finish = done)),
      })
      .execute(undefined);
    expect(lose(client)).toBe(true);
    await Promise.resolve();
    finish();
    await saving;
    expect(lose(client)).toBe(false);
  });

  it("holds while something with sound plays", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "paused", { value: false });
    document.body.append(video);
    expect(lose()).toBe(true);
    video.muted = true;
    expect(lose()).toBe(false);
  });
});

it("holds while a link's video is open in its own frame", () => {
  document.body.innerHTML = "<iframe></iframe>";
  expect(lose()).toBe(true);
});
