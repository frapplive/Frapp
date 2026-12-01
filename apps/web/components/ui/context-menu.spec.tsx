import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { stubPhoneWidth } from "@/tests/phone-width";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "./context-menu";

/*
 * Where a right-click or long-press menu opens (#6398). jsdom lays nothing
 * out, so this pins the axis each width places the menu on, through the
 * `data-side` Radix stamps on it: beside the pointer on a wide screen, above
 * or below the press at phone width. jsdom's viewport is 0px, so Radix flips
 * to whichever side of that axis it last tried; the axis is what matters,
 * since only above-or-below lets the menu slide sideways onto the screen.
 * `tests/visual/menu-floor.spec.ts` measures it on a real 375px screen.
 */
function Row() {
  return (
    <ContextMenu>
      <ContextMenuTrigger>
        <span>Homework 2</span>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem>Copy link</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

async function openAt(x: number, y: number) {
  fireEvent.contextMenu(screen.getByText("Homework 2"), {
    clientX: x,
    clientY: y,
  });
  return screen.findByRole("menu");
}

describe("ContextMenuContent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens beside the pointer on a wide screen", async () => {
    render(<Row />);
    const menu = await openAt(700, 300);
    expect(["left", "right"]).toContain(menu.getAttribute("data-side"));
  });

  it("opens below the press at phone width, where it can slide to stay on screen", async () => {
    stubPhoneWidth();
    render(<Row />);
    const menu = await openAt(200, 300);
    expect(["top", "bottom"]).toContain(menu.getAttribute("data-side"));
  });
});
