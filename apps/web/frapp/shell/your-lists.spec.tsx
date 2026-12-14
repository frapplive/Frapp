import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { MORE_PANE_WORDS } from "@repo/validation";
import { OpenChannelProvider, useOpenChannel } from "./open-channel";
import { YourLists } from "./your-lists";

/** What the open conversation has been asked to open, as it reads it. */
function Asked() {
  const { paneAsked } = useOpenChannel();
  return (
    <output aria-label="asked">
      {paneAsked ? `${paneAsked.channelId} ${paneAsked.pane}` : "nothing"}
    </output>
  );
}

const asked = () => screen.getByRole("status", { name: "asked" });

/** The member's Saved and Threads at the top of the chat rail (#7899). */
describe("your lists in the chat rail", () => {
  it("asks the conversation on screen to open Saved, then Threads, beside it", async () => {
    render(
      <OpenChannelProvider>
        <YourLists channelId="c1" />
        <Asked />
      </OpenChannelProvider>,
    );
    const nav = screen.getByRole("navigation", { name: MORE_PANE_WORDS.lists });
    expect(
      [...nav.querySelectorAll("button")].map((row) => row.textContent),
    ).toEqual([MORE_PANE_WORDS.saved, MORE_PANE_WORDS.threads]);
    expect(asked()).toHaveTextContent("nothing");
    await userEvent.click(
      screen.getByRole("button", { name: MORE_PANE_WORDS.saved }),
    );
    expect(asked()).toHaveTextContent("c1 saved");
    await userEvent.click(
      screen.getByRole("button", { name: MORE_PANE_WORDS.threads }),
    );
    expect(asked()).toHaveTextContent("c1 threads");
  });

  it("draws nothing while no conversation is on screen to open them beside", () => {
    render(
      <OpenChannelProvider>
        <YourLists channelId={null} />
      </OpenChannelProvider>,
    );
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
