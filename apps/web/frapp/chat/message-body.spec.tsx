import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./record-pills", () => ({
  TaskPill: () => null,
  LinkedPill: ({ kind, id }: { kind: string; id: string }) => (
    <span data-pill={kind}>{id}</span>
  ),
}));

import {
  MentionChipTargetsContext,
  useMentionChips,
} from "@repo/hooks/mention-chips";
import { mentionTargets } from "@repo/hooks/chat-row-people";
import { SETTINGS_PAGES, settingsPagePath } from "@repo/hooks/settings-pages";
import { normalizeRow } from "@repo/chat-core/types";
import type { MentionChipRole } from "@repo/validation";
import { MessageBody } from "./message-body";
import { OnBackground } from "@repo/ui/web/message-words";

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

  it("draws a link and a record's as their words alone where nothing may open", () => {
    const words =
      "[sign up](https://example.com) at https://app.frapp.live/tasks?task=0b0e8a52-9d1f-4f0e-8c0b-1f2d3c4b5a69";
    const drawn = (links: boolean) =>
      render(<MessageBody content={words} chips={noChips} links={links} />)
        .container;
    expect(drawn(true).querySelectorAll("a, [data-pill]")).not.toHaveLength(0);
    const plain = drawn(false);
    expect(plain.querySelectorAll("a, [data-pill]")).toHaveLength(0);
    expect(plain.textContent).toContain("sign up at https://app.frapp.live/");
  });

  it("leaves emoji in code as typed", () => {
    const container = body("run `echo 🎉`");
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("code")?.textContent).toBe("echo 🎉");
  });

  it("paints code on an opaque fill over a chat background", () => {
    const words = <MessageBody content="run `ls` then" chips={noChips} />;
    const { container, rerender } = render(words);
    const solid = "ui-message-words-code--fill-solid";
    expect(container.querySelector("code")).not.toHaveClass(solid);
    rerender(
      <OnBackground.Provider value={true}>{words}</OnBackground.Provider>,
    );
    expect(container.querySelector("code")).toHaveClass(solid);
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

  it.each([
    "/settings",
    "/settings/chapter",
    "/settings/chapter/chat?view=channel&item=c1",
    ...SETTINGS_PAGES.map(settingsPagePath),
  ])("opens the Settings page at %s in the same window", (path) => {
    const link = body(`[here](${window.location.origin}${path})`).querySelector(
      "a",
    );
    expect(link?.getAttribute("href")).toBe(path);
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

/**
 * A message's saved role picks (#7614): each chips whole, by its role's
 * name now and in its colour, through the chips `useMentionChips` gives a
 * row inside the new look's targets (`mentionTargets`).
 */
describe("role chips", () => {
  const ROLE_ID = "6f1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e0f";
  const GONE_ID = "0b1c2d3e-4f50-4617-8899-aabbccddeeff";

  function Row({
    content,
    metadata,
  }: {
    content: string;
    metadata: Record<string, unknown>;
  }) {
    // The server's row through `normalizeRow`, as every read path takes it,
    // so a pick the normalized row dropped draws nothing.
    const chips = useMentionChips(
      normalizeRow({
        id: "m1",
        channel_id: "c1",
        sender_id: "u1",
        content,
        metadata,
        mentions: ["u9"],
        created_at: "2026-12-13T12:00:00.000Z",
      }),
    );
    return (
      <MessageBody content={content} chips={chips} onChip={() => vi.fn()} />
    );
  }

  function draw(
    content: string,
    metadata: Record<string, unknown>,
    roles: MentionChipRole[],
  ) {
    return render(
      <MentionChipTargetsContext.Provider value={mentionTargets([], roles)}>
        <Row content={content} metadata={metadata} />
      </MentionChipTargetsContext.Provider>,
    ).container;
  }

  it("chips a picked two-word role whole, in its colour, and never as a press", () => {
    const container = draw(
      "@Social Chairs meet at 7",
      { role_picks: [{ kind: "role", id: ROLE_ID, label: "Social Chairs" }] },
      [{ role_id: ROLE_ID, name: "Social Chairs", color: "#8FA8FF" }],
    );
    const chip = container.querySelector(".ui-message-words-mention");
    expect(chip?.textContent).toBe("@Social Chairs");
    expect(chip).toHaveStyle({ color: "#8FA8FF" });
    expect(container.querySelector("button")).toBeNull();
  });

  it("draws a renamed role by its name now, and a deleted one by its saved label, uncoloured", () => {
    const renamed = draw(
      "@Social Chairs meet at 7",
      { role_picks: [{ kind: "role", id: ROLE_ID, label: "Social Chairs" }] },
      [{ role_id: ROLE_ID, name: "Events Team", color: null }],
    );
    const chip = renamed.querySelector(".ui-message-words-mention");
    expect(chip?.textContent).toBe("@Events Team");
    expect(chip?.getAttribute("style")).toBeNull();
    cleanup();
    const gone = draw(
      "@Social Chairs meet at 7",
      { role_picks: [{ kind: "role", id: GONE_ID, label: "Social Chairs" }] },
      [],
    );
    const left = gone.querySelector(".ui-message-words-mention");
    expect(left?.textContent).toBe("@Social Chairs");
    expect(left?.getAttribute("style")).toBeNull();
  });

  it("matches by name as before when a message has no picks", () => {
    const container = draw("@Social meet at 7", {}, [
      { role_id: ROLE_ID, name: "Social", color: "#8FA8FF" },
    ]);
    const chip = container.querySelector(".ui-message-words-mention");
    expect(chip?.textContent).toBe("@Social");
    expect(chip?.getAttribute("style")).toBeNull();
  });
});
