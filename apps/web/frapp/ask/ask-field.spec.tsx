import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAskFieldStore, useAskPhotos } from "@repo/hooks";
import { ASK_ATTACH_COPY, ASK_COPY } from "@repo/validation";
import { AskField } from "./ask-field";

// The upload itself is the browser's; here each one waits for the test.
const uploads = vi.hoisted(() => ({
  finish: [] as ((path: string) => void)[],
  fail: [] as ((error: Error) => void)[],
}));
const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("./ask-photo-upload", async (load) => ({
  ...(await load<typeof import("./ask-photo-upload")>()),
  useAskPhotoUpload: () => (file: File) =>
    file.type.startsWith("image/") && file.type !== "image/heic"
      ? () =>
          new Promise<string>((resolve, reject) => {
            uploads.finish.push(resolve);
            uploads.fail.push(reject);
          })
      : null,
}));

afterEach(() => {
  cleanup();
  said.toast.mockReset();
});

/** A field with nothing attached. */
const NO_ATTACHMENTS = {
  chips: [],
  full: false,
  has: () => false,
  add: () => undefined,
  remove: () => undefined,
  sent: () => undefined,
  photos: {
    chips: [],
    full: false,
    room: 4,
    failure: null,
    retryFailed: () => undefined,
    unmet: null,
    add: () => null,
    retry: () => undefined,
    remove: () => undefined,
    ready: () => [],
    sent: () => undefined,
  },
};

/** The classes from the field's words up to the page. */
function classesAround(): string[] {
  const classes: string[] = [];
  for (
    let node: HTMLElement | null = screen.getByPlaceholderText(
      ASK_COPY.placeholder,
    );
    node;
    node = node.parentElement
  ) {
    classes.push(node.className);
  }
  return classes;
}

describe("Ask's field", () => {
  const draw = (onStop: (() => void) | null = null) =>
    render(
      <AskField
        field={createRef()}
        value=""
        onChange={() => undefined}
        onSend={() => undefined}
        unmet={null}
        onStop={onStop}
        attach={NO_ATTACHMENTS}
        attachKinds={[]}
      />,
    );

  // #7560: it grows with its words as the composer does, so it keeps one
  // line's pill but stops its corner there instead of stretching into a
  // capsule.
  it("takes the composer's corner, and its Send's", () => {
    draw();
    expect(
      classesAround().some((name) => name.includes("fr:rounded-composer")),
    ).toBe(true);
    // #7599: Send is concentric with the box.
    expect(screen.getByRole("button", { name: ASK_COPY.send })).toHaveClass(
      "fr:rounded-send",
    );
  });

  it("swaps Send for Stop while a question is being answered", async () => {
    const onStop = vi.fn();
    draw(onStop);
    expect(screen.queryByRole("button", { name: ASK_COPY.send })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: ASK_COPY.stop }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  // #8457: clicking the empty part of the box focuses the words, without
  // getting in the way of the plus or Send.
  it("focuses the textarea on mousedown beside them, not on plus or Send", async () => {
    const onSend = vi.fn();
    render(
      <AskField
        field={createRef()}
        value="When is chapter?"
        onChange={() => undefined}
        onSend={onSend}
        unmet={null}
        onStop={null}
        attach={NO_ATTACHMENTS}
        attachKinds={["channel"]}
      />,
    );
    const textarea = screen.getByPlaceholderText(ASK_COPY.placeholder);
    const plus = screen.getByRole("button", { name: ASK_ATTACH_COPY.attach });
    const send = screen.getByRole("button", { name: ASK_COPY.send });
    const foot = send.parentElement!;

    expect(textarea).not.toHaveFocus();
    fireEvent.mouseDown(foot);
    expect(textarea).toHaveFocus();

    textarea.blur();
    expect(textarea).not.toHaveFocus();
    fireEvent.mouseDown(send);
    expect(textarea).not.toHaveFocus();
    await userEvent.click(send);
    expect(onSend).toHaveBeenCalledTimes(1);

    textarea.blur();
    fireEvent.mouseDown(plus);
    expect(textarea).not.toHaveFocus();
    await userEvent.click(plus);
    expect(
      await screen.findByRole("menuitem", { name: ASK_ATTACH_COPY.photo }),
    ).toBeInTheDocument();
  });
});

// Paul, 2026-12-19: "let user send images" (#8327).
describe("Ask's field with photos", () => {
  function Field() {
    const [held] = useState(createAskFieldStore);
    const photos = useAskPhotos(held);
    return (
      <AskField
        field={createRef()}
        value="What is this?"
        onChange={() => undefined}
        onSend={() => undefined}
        unmet={null}
        onStop={null}
        attach={{ ...NO_ATTACHMENTS, photos }}
        attachKinds={[]}
      />
    );
  }
  const paste = (file: File) =>
    fireEvent.paste(screen.getByPlaceholderText(ASK_COPY.placeholder), {
      clipboardData: { files: [file], items: [], getData: () => "" },
    });

  it("puts a pasted image on the field, and Send waits until it is up", async () => {
    globalThis.URL.createObjectURL = () => "blob:pasted";
    uploads.finish = [];
    render(<Field />);
    paste(new File(["x"], "flyer.png", { type: "image/png" }));
    expect(screen.getByAltText("photo, uploading")).toBeTruthy();
    const send = screen.getByRole("button", { name: ASK_COPY.send });
    expect(send.getAttribute("aria-disabled")).toBe("true");
    await act(async () => uploads.finish[0]!("c/u/flyer.png"));
    expect(send.getAttribute("aria-disabled")).not.toBe("true");
  });

  it("says in an error toast that a photo didn't upload, whose Try again sends it", async () => {
    globalThis.URL.createObjectURL = () => "blob:pasted";
    uploads.finish = [];
    uploads.fail = [];
    render(<Field />);
    paste(new File(["x"], "flyer.png", { type: "image/png" }));
    await act(async () => uploads.fail[0]!(new Error("no")));
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: ASK_ATTACH_COPY.photoFailed,
      }),
    );
    // Grey with nothing turning over it: it isn't on its way.
    expect(screen.getByAltText("photo")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    await act(async () => said.toast.mock.calls[0]![0].retry());
    expect(screen.getByRole("progressbar")).toBeTruthy();
    await act(async () => uploads.finish[1]!("c/u/flyer.png"));
    expect(
      screen
        .getByRole("button", { name: ASK_COPY.send })
        .getAttribute("aria-disabled"),
    ).not.toBe("true");
  });

  it("says why a file it can't take stays off the field", () => {
    render(<Field />);
    paste(new File(["x"], "photo.heic", { type: "image/heic" }));
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: ASK_ATTACH_COPY.photoRefused,
      }),
    );
    expect(screen.queryByAltText(/photo/)).toBeNull();
  });
});
