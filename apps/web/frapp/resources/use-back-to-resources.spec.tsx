import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMemo, useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A small router of the test's own, under the real kept places. */
const nav = vi.hoisted(() => ({
  entries: ["/documents"],
  listeners: new Set<() => void>(),
  go(to: string, how: "push" | "replace" = "push") {
    if (how === "replace") this.entries.pop();
    this.entries.push(to);
    this.listeners.forEach((listener) => listener());
  },
}));
vi.mock("next/navigation", () => {
  const useAddress = () =>
    useSyncExternalStore(
      (listener) => {
        nav.listeners.add(listener);
        return () => nav.listeners.delete(listener);
      },
      () => nav.entries.at(-1)!,
    );
  const router = {
    push: (to: string) => nav.go(to),
    replace: (to: string) => nav.go(to, "replace"),
  };
  return {
    useRouter: () => router,
    usePathname: () => useAddress().split("?")[0]!,
    useSearchParams: () => {
      const search = useAddress().split("?")[1];
      return useMemo(() => new URLSearchParams(search), [search]);
    },
  };
});

import { RememberAddress } from "../shell/place-address";
import { NEW_MINUTES_PATH, accessPath, uploadPath } from "./resource-paths";
import { useBackToResources } from "./use-back-to-resources";

function Form() {
  const back = useBackToResources();
  return back ? (
    <button type="button" onClick={back.onBack}>
      Back to {back.to}
    </button>
  ) : (
    <p>Goes back its own way</p>
  );
}

/** Each address walked to in turn, and the form at the last one. */
const walk = (...addresses: string[]) => {
  nav.entries = [addresses[0]!];
  render(
    <>
      <RememberAddress />
      <Form />
    </>,
  );
  for (const to of addresses.slice(1)) act(() => nav.go(to));
};

beforeEach(() => window.history.replaceState(null, "", "/"));
afterEach(cleanup);

describe("the way back from a form opened on Resources' own page", () => {
  it.each([
    ["Upload to a folder", uploadPath("House")],
    ["a folder's Permissions", accessPath("folder-1", null)],
    ["New minutes", NEW_MINUTES_PATH],
    ["Upload backwork", "/backwork/upload"],
  ])("is that page, in the form's place, for %s", async (_form, address) => {
    walk("/chat", "/documents", address);
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Resources" }),
    );
    expect(nav.entries).toEqual(["/chat", "/documents", "/documents"]);
  });

  it("is the form's own for one opened in a folder, a class or a chat, or by a link", () => {
    for (const from of [
      "/documents?folder=House",
      "/documents?view=backwork&class=CHEM%20101",
      "/chat?channel=c1",
    ]) {
      walk("/documents", from, "/backwork/upload");
      expect(screen.getByText("Goes back its own way")).toBeInTheDocument();
      cleanup();
    }
  });
});
