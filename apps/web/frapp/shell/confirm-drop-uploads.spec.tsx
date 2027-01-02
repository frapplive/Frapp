import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  uploadsDropNotice,
  useConfirmDropUploads,
} from "./confirm-drop-uploads";

/**
 * The new shell asks before a chapter switch or a sign-out drops
 * Backwork files (#3499), the files of a message already sent (#9543), or
 * those picked for a folder or an album, that aren't uploaded yet.
 */

const state = vi.hoisted(() => ({
  notice: null as string | null,
  sending: null as string | null,
  picked: null as string | null,
}));
vi.mock("@/lib/chat/sending-files", () => ({
  sendingDropNotice: () => state.sending,
}));
vi.mock("@repo/hooks/picked-files", () => ({
  pickedDropNotice: () => state.picked,
}));
vi.mock("@/lib/backwork-upload/session", () => ({
  backworkDropNotice: () => state.notice,
}));

type Confirm = ReturnType<typeof useConfirmDropUploads>["confirmDrop"];
const held: { confirm: Confirm | null } = { confirm: null };
const confirm: Confirm = (action) => held.confirm!(action);
function Host() {
  const { confirmDrop, dialog } = useConfirmDropUploads();
  // Handed out from an effect, not during render.
  useEffect(() => {
    held.confirm = confirmDrop;
  });
  return dialog;
}

afterEach(cleanup);

describe("dropping unsaved uploads", () => {
  it("says every kind together, one alone, and nothing with none", () => {
    const say = (
      notice: string | null,
      sending: string | null,
      picked: string | null = null,
    ) => {
      Object.assign(state, { notice, sending, picked });
      return uploadsDropNotice("switch");
    };
    expect(say("Documents.", "Files you sent.")).toBe(
      "Documents. Files you sent.",
    );
    expect(say(null, "Files you sent.")).toBe("Files you sent.");
    expect(say("Documents.", null)).toBe("Documents.");
    expect(say("Documents.", null, "Files you picked.")).toBe(
      "Documents. Files you picked.",
    );
    expect(say(null, null)).toBeNull();
  });

  it("doesn't ask when nothing would be lost", async () => {
    state.notice = null;
    render(<Host />);
    await expect(confirm("switch")).resolves.toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks, and goes on only on the member's yes", async () => {
    state.notice =
      "2 backwork files aren't uploaded yet. Signing out drops them.";
    render(<Host />);
    let answer: Promise<boolean> | undefined;
    act(() => {
      answer = confirm("sign-out");
    });
    expect(
      screen.getByRole("dialog", {
        name: "Drop files that aren't uploaded?",
      }),
    ).toHaveTextContent("Signing out drops them.");
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await expect(answer).resolves.toBe(true);

    act(() => {
      answer = confirm("switch");
    });
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(answer).resolves.toBe(false);
  });
});
