// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { Button } from "./button";
import { Dialog, DialogCancel, useDialogChanged } from "./dialog";

async function pointerDownOutside() {
  // Radix DismissableLayer registers its document pointerdown listener in a
  // zero-delay timeout so the opening pointer event does not dismiss it.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const scrim = document.querySelector<HTMLElement>(
    '[data-state="open"]:not([role="dialog"])',
  );
  const target = scrim ?? document.body;
  const event = new MouseEvent("pointerdown", {
    bubbles: true,
    cancelable: true,
    button: 0,
    ctrlKey: false,
  });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  await act(async () => {
    target.dispatchEvent(event);
    target.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }),
    );
    await Promise.resolve();
  });
}

const captured = vi.fn();
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: (...args: unknown[]) => captured(...args),
}));

afterEach(() => {
  cleanup();
  captured.mockReset();
});

function FormDialogFixture({
  initialChanged = false,
  pending = false,
  onOpenChangeSpy,
}: {
  initialChanged?: boolean;
  pending?: boolean;
  onOpenChangeSpy?: (next: boolean) => void;
}) {
  const [open, setOpen] = useState(true);
  const [value, setValue] = useState(initialChanged ? "Draft text" : "");
  const handleOpenChange = (next: boolean) => {
    if (!next && pending) return;
    onOpenChangeSpy?.(next);
    setOpen(next);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      changed={value.trim() !== ""}
      title="Test form"
      actions={
        <>
          <DialogCancel disabled={pending} />
          <Button
            variant="main"
            onClick={() => {
              onOpenChangeSpy?.(false);
              setOpen(false);
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <input
        aria-label="Note"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
    </Dialog>
  );
}

function ChildForm() {
  const [text, setText] = useState("");
  useDialogChanged(text.trim() !== "");
  return (
    <div>
      <input
        aria-label="Child note"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <DialogCancel />
    </div>
  );
}

describe("Dialog unsaved guard", () => {
  it("closes at once on Escape and click outside when changed is false", async () => {
    const onOpenChange = vi.fn();
    render(<FormDialogFixture onOpenChangeSpy={onOpenChange} />);

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText(UNSAVED_CHANGES_WORDS.title)).toBeNull();
    expect(captured).toHaveBeenCalledWith("sheet-closed", {
      sheet: "Test form",
      how: "back",
    });

    cleanup();
    captured.mockReset();
    onOpenChange.mockReset();

    render(<FormDialogFixture onOpenChangeSpy={onOpenChange} />);
    await pointerDownOutside();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText(UNSAVED_CHANGES_WORDS.title)).toBeNull();
    expect(captured).toHaveBeenCalledWith("sheet-closed", {
      sheet: "Test form",
      how: "outside",
    });
  });

  it("asks on Escape, click outside, and Cancel when changed is true, and Keep editing preserves typed work", async () => {
    const onOpenChange = vi.fn();
    render(<FormDialogFixture onOpenChangeSpy={onOpenChange} />);

    const input = screen.getByLabelText<HTMLInputElement>("Note");
    fireEvent.change(input, { target: { value: "Typed reason" } });

    // Escape opens the ask without closing.
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByText(UNSAVED_CHANGES_WORDS.title)).toBeTruthy();

    // Keep editing closes the ask and preserves the typed value.
    fireEvent.click(
      screen.getByRole("button", { name: UNSAVED_CHANGES_WORDS.keep }),
    );
    expect(screen.queryByText(UNSAVED_CHANGES_WORDS.title)).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Note").value).toBe(
      "Typed reason",
    );

    // Click outside opens the ask without closing.
    await pointerDownOutside();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByText(UNSAVED_CHANGES_WORDS.title)).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: UNSAVED_CHANGES_WORDS.keep }),
    );

    // Guarded Cancel opens the ask without closing.
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByText(UNSAVED_CHANGES_WORDS.title)).toBeTruthy();

    // No sheet-closed recorded yet for Test form while it stayed open.
    expect(
      captured.mock.calls.filter(
        ([event, props]) =>
          event === "sheet-closed" &&
          (props as { sheet?: string })?.sheet === "Test form",
      ),
    ).toHaveLength(0);

    // Discard closes and records the close once.
    fireEvent.click(
      screen.getByRole("button", { name: UNSAVED_CHANGES_WORDS.discard }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(
      captured.mock.calls.filter(
        ([event, props]) =>
          event === "sheet-closed" &&
          (props as { sheet?: string })?.sheet === "Test form",
      ),
    ).toEqual([["sheet-closed", { sheet: "Test form", how: "cancel" }]]);
  });

  it("closes programmatically on commit without asking", () => {
    const onOpenChange = vi.fn();
    render(
      <FormDialogFixture initialChanged onOpenChangeSpy={onOpenChange} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText(UNSAVED_CHANGES_WORDS.title)).toBeNull();
  });

  it("keeps the dialog open when a save is in flight", () => {
    const onOpenChange = vi.fn();
    render(
      <FormDialogFixture
        initialChanged
        pending
        onOpenChangeSpy={onOpenChange}
      />,
    );

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByText(UNSAVED_CHANGES_WORDS.title)).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: UNSAVED_CHANGES_WORDS.discard }),
    );
    // Caller ignored close because pending is true.
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText<HTMLInputElement>("Note").value).toBe(
      "Draft text",
    );
  });

  it("guards a child form that reports dirty state through useDialogChanged", () => {
    const onOpenChange = vi.fn();
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <Dialog
          open={open}
          onOpenChange={(next) => {
            onOpenChange(next);
            setOpen(next);
          }}
          title="Child host"
        >
          {open ? <ChildForm /> : null}
        </Dialog>
      );
    }

    render(<Host />);
    fireEvent.change(screen.getByLabelText("Child note"), {
      target: { value: "New channel" },
    });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByText(UNSAVED_CHANGES_WORDS.title)).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: UNSAVED_CHANGES_WORDS.discard }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
