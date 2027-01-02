import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { FrappClientProvider } from "@repo/hooks";
import { Link } from "@repo/ui/web/page-move";
import { Popover } from "@repo/ui/web/popover";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { useOpenPerson, type CardSide } from "../shell/box";
import { boxCode } from "../shell/box-views";
import { memberAddress, PAGE_PATHS } from "../shell/pages";
import { showPlace } from "../shell/screen-history";

/**
 * Someone's card, over whatever page it was opened from:
 * where it opens, what closes it and where the focus goes. What the card holds
 * is `MemberCard`, specified in `member-card.spec.tsx`.
 */
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u1" ? "Cole Hartman" : null),
  }),
  useViewerUserId: () => "me",
}));
vi.mock("./use-chapter-directory", () => ({ useChapterDirectory: () => ({}) }));
vi.mock("./member-card", () => ({
  MemberCard: ({
    userId,
    onClose,
  }: {
    userId: string;
    onClose: () => void;
  }) => (
    <div>
      <p>Card for {userId}</p>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  ),
}));
vi.mock("../chat/outside-card", () => ({
  OutsideCard: ({ of }: { of: { userId: string; chapterId: string } }) => (
    <p>
      {of.userId} of {of.chapterId}
    </p>
  ),
}));

/** A name in a conversation, which opens the card without an address. */
function Name({
  children = "Cole",
  chapterId,
  side = "left",
}: {
  children?: string;
  chapterId?: string;
  side?: CardSide;
}) {
  const open = useOpenPerson();
  return (
    <button
      type="button"
      onClick={(event) =>
        open({ userId: "u1", chapterId, side, anchor: event.currentTarget })
      }
    >
      {children}
    </button>
  );
}

const LINKS = (
  <>
    <div role="listitem" data-member="u1">
      <Link href={memberAddress("u1")}>Cole Hartman</Link>
    </div>
    <Link href={memberAddress("u2")}>Sam Abernathy</Link>
    <Link href={memberAddress("me")}>You</Link>
    <Link href="/events?event=ev-1">Chapter meeting</Link>
  </>
);

const Providers = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <FrappClientProvider client={{} as never}>{children}</FrappClientProvider>
  </QueryClientProvider>
);

/** A page of the shell's, and beside it whatever is opened from it. */
function open(page: ReactNode = LINKS, at = "/chat?channel=c1") {
  return inShell({
    at,
    wrapper: Providers,
    draw: ({ address }) =>
      address === at ? (
        <main>
          {page}
          <input aria-label="Message" />
        </main>
      ) : (
        <section>
          <p>At {address}</p>
          {LINKS}
        </section>
      ),
  });
}

beforeAll(async () => {
  await boxCode("person")();
});

const card = (name?: string) =>
  screen.findByRole("dialog", name ? { name } : undefined);
const noCard = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

describe("a member's card opened by a link", () => {
  it("opens over the page, whose address and history stay", async () => {
    open();
    const steps = window.history.length;
    await userEvent.click(screen.getByRole("link", { name: "Cole Hartman" }));
    expect(await card("Cole Hartman")).toHaveTextContent("Card for u1");
    expect(shown()).toMatchObject({ address: "/chat?channel=c1", over: null });
    expect(window.history.length).toBe(steps);
  });

  it("opens from a record at the side too, which stays with its page", async () => {
    open();
    await userEvent.click(
      screen.getByRole("link", { name: "Chapter meeting" }),
    );
    const record = screen.getByText("At /events?event=ev-1").parentElement!;
    await userEvent.click(
      within(record).getByRole("link", { name: "Sam Abernathy" }),
    );
    expect(await card()).toHaveTextContent("Card for u2");
    expect(spotOf(record)).toBe("side");
    expect(spotOf(screen.getByRole("main"))).toBe("middle");
  });

  it("closes from the same row, and one at a time", async () => {
    open();
    const cole = screen.getByRole("link", { name: "Cole Hartman" });
    await userEvent.click(cole);
    await card();
    await userEvent.click(screen.getByRole("link", { name: "Sam Abernathy" }));
    expect(await card()).toHaveTextContent("Card for u2");
    await userEvent.click(cole);
    expect(await card()).toHaveTextContent("Card for u1");
    await userEvent.click(cole);
    await noCard();
  });

  it("is your Profile at the side when it names you", async () => {
    open();
    await userEvent.click(screen.getByRole("link", { name: "You" }));
    const profile = await screen.findByText(`At ${PAGE_PATHS.profile}`);
    expect(spotOf(profile)).toBe("side");
    expect(screen.queryByRole("dialog")).toBeNull();
    await goBack();
    expect(shown()).toMatchObject({ address: "/chat?channel=c1", over: null });
  });

  it("goes when another page opens under it", async () => {
    open();
    await userEvent.click(screen.getByRole("link", { name: "Cole Hartman" }));
    await card();
    act(() => showPlace("/photos"));
    await noCard();
  });
});

describe("a member's card", () => {
  it("opens beside the name, named for them, and the same press closes it", async () => {
    open(<Name />);
    const name = screen.getByRole("button", { name: "Cole" });
    await userEvent.click(name);
    expect(await card("Cole Hartman")).toHaveTextContent("Card for u1");
    await userEvent.click(name);
    await noCard();
  });

  it("is the other card where they speak for another chapter", async () => {
    open(<Name chapterId="delta" />);
    const name = screen.getByRole("button", { name: "Cole" });
    await userEvent.click(name);
    expect(await card()).toHaveTextContent("u1 of delta");
    await userEvent.click(name);
    await noCard();
  });

  it("gives focus back to a row's own control when it hangs from the row", async () => {
    open();
    const cole = screen.getByRole("link", { name: "Cole Hartman" });
    await userEvent.click(cole);
    await card();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(cole).toHaveFocus());
  });

  it("closes on Escape, and gives focus back to the name", async () => {
    open(<Name />);
    const name = screen.getByRole("button", { name: "Cole" });
    await userEvent.click(name);
    await card();
    await userEvent.keyboard("{Escape}");
    await noCard();
    await waitFor(() => expect(name).toHaveFocus());
  });

  it("keeps the focus as the list it was opened from closes, and gives it back to that list's button", async () => {
    function Notices() {
      const [listed, setListed] = useState(false);
      return (
        <Popover
          label="Notices"
          open={listed}
          onOpenChange={setListed}
          trigger={<button type="button">Bell</button>}
        >
          <div onClickCapture={() => setListed(false)}>
            <Name />
          </div>
        </Popover>
      );
    }
    open(<Notices />);
    const bell = screen.getByRole("button", { name: "Bell" });
    bell.focus();
    await userEvent.keyboard("{Enter}");
    (await screen.findByRole("button", { name: "Cole" })).focus();
    await userEvent.keyboard("{Enter}");
    const cole = await card("Cole Hartman");
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(screen.queryByRole("dialog", { name: "Notices" })).toBeNull();
    expect(cole).toContainElement(document.activeElement as HTMLElement);
    await userEvent.keyboard("{Escape}");
    await noCard();
    await waitFor(() => expect(bell).toHaveFocus());
  });

  it("leaves focus where a press outside put it", async () => {
    open(<Name />);
    await userEvent.click(screen.getByRole("button", { name: "Cole" }));
    await card();
    const field = screen.getByRole("textbox", { name: "Message" });
    await userEvent.click(field);
    await noCard();
    await new Promise((done) => setTimeout(done, 10));
    expect(field).toHaveFocus();
  });
});
