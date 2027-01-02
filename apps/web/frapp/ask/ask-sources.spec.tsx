import { screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { FrappClientProvider } from "@repo/hooks";
import type { AskSource } from "@repo/validation";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { AskSourcesFold, SourceMention } from "./ask-sources";

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));

const SAID: AskSource = {
  id: "s1",
  kind: "chat",
  title: "#philanthropy",
  detail: null,
  date: null,
  target: { type: "message", channel_id: "c2", message_id: "m9" },
};

it("reads a message an answer came from in the middle, with the answer's conversation at its side", async () => {
  const queryClient = new QueryClient();
  inShell({
    at: "/chat?channel=c1",
    draw: ({ address }) =>
      address === "/chat?channel=c1" ? (
        <section aria-label="the answer">
          <AskSourcesFold sources={[SAID]} />
          <SourceMention source={SAID}>#philanthropy</SourceMention>
        </section>
      ) : (
        <p>the message</p>
      ),
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <FrappClientProvider client={{} as never} chapterId="chapter">
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    ),
  });
  const answer = screen.getByRole("region", { name: "the answer" });
  await userEvent.click(screen.getByRole("button", { name: /1 source$/ }));
  const row = screen.getByRole("link", { name: /^Source 1/ });
  const named = screen.getByRole("link", { name: "#philanthropy" });
  for (const press of [row, named]) {
    await userEvent.click(press);
    expect(spotOf(screen.getByText("the message"))).toBe("middle");
    expect(spotOf(answer)).toBe("side");
    await goBack();
    expect(shown().address).toBe("/chat?channel=c1");
    expect(screen.queryByText("the message")).toBeNull();
  }
});
