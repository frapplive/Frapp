import { act, render, type RenderResult } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime";
import {
  useMemo,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";
import { onTestFinished, vi } from "vitest";
import { closeBox } from "@/frapp/shell/box";
import { LastInput } from "@repo/ui/web/last-input";
import { useRouter } from "@repo/ui/web/page-move";
import * as pageViews from "@/frapp/shell/page-views";
import type { Screen } from "@/frapp/shell/screen";
import { ScreenPanes, ScreenProvider } from "@/frapp/shell/screen-panes";
import { readScreen } from "@/frapp/shell/screen-history";
import { setAddress, useAddressSearchParams } from "./address-search-params";

/**
 * Draws a spec's pages the way the shell does: in its real panes, each with
 * an address, moves and a header of its own, moved by the real history. The
 * page under what is open is there too, so a spec can say what stands where
 * and what the arrow goes back to (`spec/ui/web-dashboard/README.md` § What
 * opens where).
 *
 *   inShell({
 *     at: "/documents",
 *     draw: ({ address }) => address.startsWith("/meetings/") ? <MeetingRecord /> : <ResourcesPage />,
 *     wrapper: Providers,
 *   });
 *
 * A spec that uses it mocks no `next/navigation`. The window is wide, with
 * room for two panes, unless `form` says otherwise.
 */
export function inShell({
  at,
  draw,
  form = "wide",
  panel = null,
  shell,
  sidebar,
  wrapper: Wrapper = ({ children }) => children,
}: {
  at: string;
  draw: (at: { address: string }) => ReactNode;
  /** The window's width: room for two panes, for one, or one and a rail. */
  form?: "wide" | "narrow" | "rail";
  /** Frapp Intelligence, open beside the page or over it. */
  panel?: "beside" | "over" | null;
  /** The whole shell, which draws the panes itself. */
  shell?: ReactNode;
  /** What stands in no pane, given the move the shell gives its sidebar. */
  sidebar?: (open: (address: string) => void) => ReactNode;
  wrapper?: ComponentType<{ children: ReactNode }>;
}): RenderResult {
  const width = window.innerWidth;
  const resize = (to: number) => {
    window.innerWidth = to;
    window.dispatchEvent(new Event("resize"));
  };
  resize({ wide: 1440, narrow: 1000, rail: 600 }[form]);
  const drawn = vi
    .spyOn(pageViews, "drawnAt")
    .mockImplementation((address) => ({
      warm: () => Promise.resolve(),
      draw: () => draw({ address }),
    }));
  onTestFinished(() => {
    drawn.mockRestore();
    act(() => {
      resize(width);
      closeBox();
      setAddress("/");
    });
  });
  setAddress(at);
  return render(
    <Wrapper>
      <NextAt>
        <LastInput />
        <ScreenProvider>
          {sidebar ? <FromSidebar draw={sidebar} /> : null}
          {shell ?? <ScreenPanes panel={panel}>{null}</ScreenPanes>}
        </ScreenProvider>
      </NextAt>
    </Wrapper>,
  );
}

function FromSidebar({
  draw,
}: {
  draw: (open: (address: string) => void) => ReactNode;
}) {
  return draw(useRouter().push);
}

/** What the window shows: `{ address, size, over }` (`shell/screen.ts`). */
export const shown = (): Screen => readScreen();

/** The pane a page stands in, `null` when it isn't on screen. */
export function spotOf(element: Element | null): "middle" | "side" | null {
  const pane = element?.closest(
    '[class~="fr:-order-2"], [class~="fr:-order-1"]',
  );
  if (!pane) return null;
  return pane.className.includes("fr:-order-2") ? "middle" : "side";
}

/** The browser's Back, and the page's answer to it. */
export const goBack = () => travel(-1);
export const goForward = () => travel(1);

async function travel(by: 1 | -1): Promise<void> {
  await act(async () => {
    const landed = new Promise((resolve) =>
      window.addEventListener("popstate", resolve, { once: true }),
    );
    window.history.go(by);
    await landed;
  });
}

/** Next's own contexts, following the History API as Next does. */
function NextAt({ children }: { children: ReactNode }): ReactElement {
  const search = useAddressSearchParams();
  const pathname = window.location.pathname;
  const [router] = useState(() => ({
    back: () => window.history.back(),
    forward: () => window.history.forward(),
    refresh: vi.fn(),
    prefetch: vi.fn(async () => {}),
    push: vi.fn((href: string) => window.history.pushState(null, "", href)),
    replace: vi.fn((href: string) =>
      window.history.replaceState(null, "", href),
    ),
  }));
  const at = useMemo(() => search, [search]);
  return (
    // `next/link` is the old router's outside Next's own build, and asks it.
    <RouterContext value={router as never}>
      <AppRouterContext value={router as never}>
        <PathnameContext value={pathname}>
          <SearchParamsContext value={at}>{children}</SearchParamsContext>
        </PathnameContext>
      </AppRouterContext>
    </RouterContext>
  );
}
