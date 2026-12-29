import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { dialogLook } from "./dialog.look";
import { Dialog as PhoneDialog } from "./dialog.phone";
import { dialogStates } from "./dialog.states";
import { Dialog as WebDialog } from "./dialog.web";

vi.mock("@radix-ui/react-dialog", () => {
  const Bare = ({ children }: { children: React.ReactNode }) => children;
  return {
    Root: Bare,
    Portal: Bare,
    Overlay: "i",
    Content: "section",
    Title: "h2",
    Description: "p",
  };
});
// The bar it grows out of is a phone's own, and is tested there.
vi.mock("../bar/bar-grown.phone", () => {
  const Bare = ({ children }: { children: React.ReactNode }) => children;
  return { BarGrown: Bare, BarPull: Bare };
});
vi.mock("../bar-host/bar-host.phone", () => ({ useBarTab: () => null }));
vi.mock("../haptics/haptics.phone", () => ({ commitHaptic: vi.fn() }));

describe.each(Object.entries(dialogStates))("%s", (_, { props, draws }) => {
  it("draws its parts and its words, in one look on both", () => {
    const { children, ...said } = props;
    const web = draw(WebDialog, {
      ...said,
      open: true,
      onOpenChange: vi.fn(),
      children: children && <label>{children}</label>,
    });
    const phone = draw(PhoneDialog, {
      ...said,
      open: true,
      onClose: vi.fn(),
      actions: null,
      children: children && <label>{children}</label>,
    });
    expect(partsOnWeb(dialogLook, web)).toEqual(draws);
    expect(partsOnPhone(dialogLook, phone)).toEqual(draws);
    const { onWeb, onPhone } = drawnAlike(dialogLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    const says = [props.title, props.line, children].filter(Boolean);
    expect(words(web)).toEqual(says);
    expect(words(phone)).toEqual(says);
  });
});

// A browser is told of no line to break at when what holds the words keeps
// their whole width.
it("breaks a long title instead of running past its edge", () => {
  expect(dialogLook.parts.title.base.flexShrink).toBe(1);
});
