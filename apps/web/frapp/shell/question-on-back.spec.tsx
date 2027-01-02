import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog } from "@repo/ui/web/dialog";
import { Link } from "@repo/ui/web/page-move";
import { UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { goBack, goForward, inShell, shown } from "@/tests/in-shell";
import { leave, moveTo } from "./screen-history";

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));
afterEach(cleanup);

/**
 * A question over the page and the browser's Back, which moves the page under
 * it: the kit's `Dialog` closes as Escape closes it, wherever it was opened.
 */
const TASK = "/events?task=t1";
const ROSTER = "/members?tab=alumni";

/** What the question holds: words typed in it, or a save on its way. */
let holds: { changed?: boolean; busy?: boolean } = {};
function Page() {
  const [asking, setAsking] = useState(false);
  return (
    <div>
      <Link href={ROSTER}>To the roster</Link>
      <button onClick={() => setAsking(true)}>Ask</button>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title="Delete it?"
        {...holds}
      />
    </div>
  );
}
const question = () => screen.queryByRole("dialog", { name: "Delete it?" });
/** A page that is the same one wherever its address moves to, and asks. */
const ask = async (held: typeof holds = {}) => {
  holds = held;
  inShell({ at: "/members", draw: () => <Page /> });
  await userEvent.click(screen.getByText("To the roster"));
  expect(shown().address).toBe(ROSTER);
  await userEvent.click(screen.getByText("Ask"));
  expect(question()).toBeTruthy();
};

describe("a question over the page", () => {
  it("closes as Back moves the page, and Forward doesn't ask it again", async () => {
    await ask();
    await goBack();
    await waitFor(() => expect(question()).toBeNull());
    expect(shown().address).toBe("/members");
    await goForward();
    expect(shown().address).toBe(ROSTER);
    expect(question()).toBeNull();
  });

  it("asks first when something was typed in it", async () => {
    await ask({ changed: true });
    await goBack();
    expect(screen.getByText(UNSAVED_CHANGES_WORDS.title)).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: UNSAVED_CHANGES_WORDS.keep }),
    );
    expect(question()).toBeTruthy();
    await goForward();
    await userEvent.click(
      screen.getByRole("button", { name: UNSAVED_CHANGES_WORDS.discard }),
    );
    await waitFor(() => expect(question()).toBeNull());
  });

  it("stays while what it asked about is being done", async () => {
    await ask({ busy: true });
    await goBack();
    expect(question()).toBeTruthy();
  });

  it("stays as the app closes something else itself", async () => {
    await ask();
    act(() => moveTo(TASK, { key: null, mode: "push" }));
    await act(async () => {
      const landed = new Promise((done) =>
        window.addEventListener("popstate", done, { once: true }),
      );
      leave("task:t1");
      await landed;
    });
    expect(shown().address).toBe(ROSTER);
    expect(question()).toBeTruthy();
  });
});
