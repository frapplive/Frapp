import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import { FrappClientProvider } from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { Link, usePathname } from "@repo/ui/web/page-move";
import { inShell, shown } from "@/tests/in-shell";
import { useGoToPlace, usePlaceLink, useRememberPlace } from "./kept-places";
import { usePlacePathname } from "./use-address";

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));

/** A place's row in the sidebar, and a menu's row for it. */
function Row({ path }: { path: string }) {
  const { href, onNavigate } = usePlaceLink(path, usePlacePathname() === path);
  const goToPlace = useGoToPlace();
  return (
    <>
      <Link href={href} onNavigate={onNavigate}>{`Row ${path}`}</Link>
      <button onClick={() => goToPlace(path)}>{`Menu ${path}`}</button>
    </>
  );
}
function Sidebar() {
  useRememberPlace();
  return (
    <>
      <Row path="/documents" />
      <Row path="/chat" />
      <Row path="/members" />
    </>
  );
}

const LINKS = [
  "/chat",
  "/documents?folder=f1",
  "/events?event=e1",
  "/chat?channel=c1&message=x1",
  "/members?tab=alumni",
  "/settings",
];
/** A page that is only its links, named for where it is. */
function Page() {
  const pathname = usePathname();
  return LINKS.map((href) => (
    <Link key={href} href={href}>{`${pathname} to ${href}`}</Link>
  ));
}
const client = createFrappClient({ baseUrl: "http://localhost" });
const Providers = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <FrappClientProvider client={client} userId="me" chapterId="chapter-a">
      {children}
    </FrappClientProvider>
  </QueryClientProvider>
);
const open = (at: string) =>
  inShell({
    at,
    sidebar: () => <Sidebar />,
    wrapper: Providers,
    draw: () => <Page />,
  });
const press = (words: string) =>
  userEvent.click(screen.getByText(words, { exact: true }));
const row = (path: string) =>
  screen.getByText(`Row ${path}`).getAttribute("href");

beforeEach(() => dropAllKeptDrafts());
afterEach(cleanup);

describe("a place is found as it was left (#8644)", () => {
  it("opens where it was from its row and from a menu, and at its top while it is open", async () => {
    open("/documents");
    await press("/documents to /documents?folder=f1");
    // Open, its row is the way out of the folder.
    expect(row("/documents")).toBe("/documents");
    await press("Row /chat");
    expect(row("/documents")).toBe("/documents?folder=f1");
    await press("Row /documents");
    expect(shown()).toMatchObject({ address: "/documents?folder=f1" });
    await press("Row /documents");
    await waitFor(() => expect(shown().address).toBe("/documents"));

    await press("/documents to /documents?folder=f1");
    await press("Menu /chat");
    await press("Menu /documents");
    expect(shown().address).toBe("/documents?folder=f1");
  });

  it("closes what was open over a place, and never opens it again", async () => {
    open("/documents?folder=f1");
    await press("/documents to /events?event=e1");
    expect(shown().over?.address).toBe("/documents?folder=f1");
    await press("Row /chat");
    expect(shown()).toMatchObject({ address: "/chat", over: null });
    // The event was no part of Resources, nor of the place it is on a list of.
    expect(row("/documents")).toBe("/documents?folder=f1");
    await press("Row /documents");
    expect(shown()).toMatchObject({
      address: "/documents?folder=f1",
      over: null,
    });
  });

  it("closes what is open over the place by its own row", async () => {
    open("/documents");
    await press("/documents to /events?event=e1");
    await press("Row /documents");
    expect(shown()).toMatchObject({ address: "/documents", over: null });
  });

  it("keeps a tab, and never what a link asked for once", async () => {
    open("/members");
    await press("/members to /members?tab=alumni");
    await press("/members to /chat?channel=c1&message=x1");
    expect(row("/members")).toBe("/members?tab=alumni");
    await press("Row /members");
    expect(row("/chat")).toBe("/chat?channel=c1");
  });

  it("keeps the place under Settings, which is over it", async () => {
    open("/documents?folder=f1");
    await press("/documents to /settings");
    expect(row("/documents")).toBe("/documents");
    expect(shown().over?.address).toBe("/documents?folder=f1");
  });
});
