import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { useOpen, useRouter } from "@repo/ui/web/page-move";
import { goBack, inShell, spotOf } from "@/tests/in-shell";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { chatAddress, useOpenChannel } from "./open-channel";

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));

/** What the sidebar lights its row by: it stands outside every pane. */
function Lit() {
  const { channelId, threadId } = useOpenChannel();
  return <p data-testid="lit">{`${channelId} ${threadId}`}</p>;
}

/** A page that opens another conversation, and its own thread. */
function Page({ name }: { name: string }) {
  const open = useOpen();
  const router = useRouter();
  return (
    <>
      <Pane aria-label={name}>
        <PaneHeader title={name} />
        <button onClick={() => open(chatAddress("c2"), "side")}>
          {`${name} beside`}
        </button>
        <button
          onClick={() => router.push("/documents")}
        >{`${name} away`}</button>
      </Pane>
      <Lit />
    </>
  );
}
const press = (name: string) => userEvent.click(screen.getByText(name));
const lit = () =>
  screen.getAllByTestId("lit").map((element) => element.textContent);

it("lights the channel the place names, whatever is opened over it", async () => {
  inShell({
    at: "/chat?channel=c1&thread=t1",
    draw: ({ address }) => (
      <Page name={address.includes("c2") ? "second" : "first"} />
    ),
  });
  expect(lit()).toEqual(["c1 t1"]);
  await press("first beside");
  expect(spotOf(screen.getByRole("region", { name: "second" }))).toBe("side");
  // Two conversations are open, and the row is still the page's.
  expect(lit()).toEqual(["c1 t1", "c1 t1"]);
  await press("second away");
  expect(new Set(lit())).toEqual(new Set(["null null"]));
  await goBack();
  expect(new Set(lit())).toEqual(new Set(["c1 t1"]));
});
