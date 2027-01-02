import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { takeStagedCard } from "@repo/chat-core/staged-card";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { afterEach, expect, it, vi } from "vitest";
import { inShell, spotOf } from "@/tests/in-shell";
import { SendInChatPicker } from "./send-in-chat-picker";

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "me",
}));
vi.mock("./forward-picker", () => ({
  ForwardPicker: ({
    onPick,
  }: {
    onPick: (to: { id: string; direct: boolean }) => void;
  }) => (
    <button onClick={() => onPick({ id: "c1", direct: false })}>general</button>
  ),
}));
afterEach(cleanup);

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
  await userEvent.click(screen.getByRole("button", { name: "general" }));
  expect(spotOf(screen.getByText(/^\/chat.*c1/))).toBe("side");
  expect(spotOf(screen.getByRole("heading", { name: "Chapter" }))).toBe(
    "middle",
  );
  expect(takeStagedCard("c1")).toBe(card);
});
