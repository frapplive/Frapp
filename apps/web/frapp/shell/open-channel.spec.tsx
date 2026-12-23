import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  OpenChannelProvider,
  useOpenChannel,
  useOpenChannelDesk,
} from "./open-channel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe("saying which conversation is open (#7607)", () => {
  it("draws what lights the row, and not the conversation that said it", () => {
    const conversationDrawn = vi.fn();
    let show: ReturnType<typeof useOpenChannelDesk>["show"] = () => undefined;
    function Conversation() {
      conversationDrawn();
      show = useOpenChannelDesk().show;
      return null;
    }
    function Lit() {
      const { channelId, threadId } = useOpenChannel();
      return <p>{`${channelId} ${threadId}`}</p>;
    }
    render(
      <OpenChannelProvider>
        <Conversation />
        <Lit />
      </OpenChannelProvider>,
    );
    act(() => show("c1", "t1"));
    expect(screen.getByText("c1 t1")).toBeInTheDocument();
    act(() => show("c2"));
    expect(screen.getByText("c2 null")).toBeInTheDocument();
    expect(conversationDrawn).toHaveBeenCalledTimes(1);
  });
});
