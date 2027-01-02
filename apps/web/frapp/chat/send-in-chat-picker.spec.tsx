import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { receiveStagedCard } from "@repo/chat-core/staged-card";
import { receiveStagedWords } from "@repo/chat-core/staged-words";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { SendInChatPicker } from "./send-in-chat-picker";

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "viewer",
}));
// What it lists, and that a pick closes it, is `forward-picker.spec.tsx`'s.
vi.mock("./forward-picker", () => ({
  ForwardPicker: (props: {
    onPick: (to: { id: string; label: string; direct: boolean }) => void;
    onClose: () => void;
  }) => (
    <button
      onClick={() => {
        props.onPick({ id: "dm-1", label: "Maya Kim", direct: true });
        props.onClose();
      }}
    >
      to Maya Kim
    </button>
  ),
}));

it("opens the conversation beside what was sent, with its card waiting", async () => {
  const card = { kind: "event", recordId: "e1" } as ComposerCard;
  inShell({
    at: "/events?event=e1",
    draw: ({ address }) =>
      address === "/events?event=e1" ? (
        <>
          <h1>Chapter</h1>
          <SendInChatPicker card={() => card} onClose={() => undefined} />
        </>
      ) : (
        <p>{address}</p>
      ),
  });
  await userEvent.click(screen.getByRole("button", { name: "to Maya Kim" }));
  expect(spotOf(screen.getByText("/messages?channel=dm-1"))).toBe("side");
  expect(spotOf(screen.getByRole("heading", { name: "Chapter" }))).toBe(
    "middle",
  );
  const box = vi.fn();
  receiveStagedCard("dm-1", box)();
  expect(box).toHaveBeenCalledExactlyOnceWith(card);
});

function Vote() {
  const [asks, setAsks] = useState(false);
  return (
    <section aria-label="a vote">
      <button onClick={() => setAsks(true)}>Send in chat</button>
      {asks ? (
        <SendInChatPicker
          words="https://app.example/recruitment/vote/v1"
          onClose={() => setAsks(false)}
        />
      ) : null}
    </section>
  );
}

it("opens the conversation at the side with the link waiting in its box, and the page stays", async () => {
  inShell({
    at: "/recruitment",
    draw: ({ address }) =>
      address === "/recruitment" ? <Vote /> : <p>their conversation</p>,
  });
  await userEvent.click(screen.getByRole("button", { name: "Send in chat" }));
  await userEvent.click(screen.getByRole("button", { name: "to Maya Kim" }));
  expect(shown().address).toBe("/messages?channel=dm-1");
  expect(spotOf(screen.getByText("their conversation"))).toBe("side");
  expect(spotOf(screen.getByRole("region", { name: "a vote" }))).toBe("middle");
  const box = vi.fn();
  receiveStagedWords("dm-1", box)();
  expect(box).toHaveBeenCalledWith("https://app.example/recruitment/vote/v1");
  await goBack();
  expect(screen.queryByText("their conversation")).toBeNull();
});
